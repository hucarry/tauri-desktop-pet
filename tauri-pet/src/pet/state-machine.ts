import type {
  Action,
  AnchorPose,
  Bridge,
  Category,
  Drive,
  ModeWeights,
  Personality,
  TickContext,
  Trigger,
} from './types'
import { ACTIONS, INITIAL_ACTION_ID, getActionById } from './actions'
import { findBridge } from './bridges'
import { hasBuiltinClip } from './clips'
import { INITIAL_DRIVE, deriveModeWeights, tickDrive } from './drive'
import { DEFAULT_PERSONALITY_ID, getPersonality } from './personalities'
import { TRIGGERS } from './triggers'

/** 当前可见的"播放项"：要么是动作，要么是过渡桥接片段 */
export type PlayingItem =
  { kind: 'action'; action: Action } | { kind: 'bridge'; bridge: Bridge; thenAction: Action }

/** 状态机对外发出的事件 */
export interface StateMachineEvents {
  /** 应当播放的素材改变（外层调用 video.src=...） */
  onPlay: (item: PlayingItem) => void
  /** 调试信息更新（开发期 overlay 用） */
  onDebug?: (snapshot: DebugSnapshot) => void
}

export interface DebugSnapshot {
  drive: Drive
  modeWeights: ModeWeights
  current: PlayingItem
  personalityId: string
  pendingTriggers: number
}

export interface StateMachineOptions {
  hasClip?: (item: Action | Bridge) => boolean
  personalityId?: string
  /** Drive tick 频率（默认 1s 一次） */
  driveTickMs?: number
  /** 调试事件节流间隔 */
  debugTickMs?: number
  /** 初始是否输出调试信息（默认 false，overlay 隐藏时不空跑计时器） */
  debugEnabled?: boolean
}

/* ---------- 工具：带权重的随机抽样 ---------- */

/** 在数组中按权重函数抽一个；空数组返回 undefined */
export function weightedPick<T>(items: readonly T[], weightOf: (t: T) => number): T | undefined {
  const total = items.reduce((s, it) => s + Math.max(0, weightOf(it)), 0)
  if (total <= 0) return undefined
  let r = Math.random() * total
  for (const it of items) {
    const weight = Math.max(0, weightOf(it))
    if (weight <= 0) continue
    r -= weight
    if (r <= 0) return it
  }
  return items[items.length - 1]
}

/* ---------- 主类 ---------- */

export class PetStateMachine {
  private drive: Drive = { ...INITIAL_DRIVE }
  private personality: Personality
  private current: PlayingItem
  private currentStartedAt = 0

  private triggerQueue: Trigger[] = []
  private activeTriggerPriority = 0
  private returnToIdle = false

  private lastInteractionAt = Date.now()
  private mouseNearby = false

  private driveTimer: number | undefined
  private debugTimer: number | undefined
  private debugEnabled = false

  constructor(
    private events: StateMachineEvents,
    private opts: StateMachineOptions = {},
  ) {
    this.personality = getPersonality(opts.personalityId ?? DEFAULT_PERSONALITY_ID)
    this.debugEnabled = opts.debugEnabled ?? false
    const initial = getActionById(INITIAL_ACTION_ID)
    if (!initial) {
      throw new Error(`INITIAL_ACTION_ID '${INITIAL_ACTION_ID}' not found in ACTIONS`)
    }
    this.current = { kind: 'action', action: initial }
  }

  /** 启动：触发首次播放，启动 tick 计时器 */
  start(): void {
    if (this.current.kind === 'action' && !this.hasClip(this.current.action)) {
      const available = this.pickNextAction()
      if (available) this.current = { kind: 'action', action: available }
    }
    this.currentStartedAt = Date.now()
    if (this.current.kind === 'action' && this.hasClip(this.current.action)) {
      this.events.onPlay(this.current)
    }

    const driveTickMs = this.opts.driveTickMs ?? 1000
    this.driveTimer = window.setInterval(() => this.driveTick(), driveTickMs)

    // debug timer 按需启动：overlay 默认隐藏时不空跑，24h 常驻场景省 CPU
    if (this.debugEnabled) this.startDebugTimer()
  }

  /** 停止：清理所有定时器 */
  stop(): void {
    if (this.driveTimer !== undefined) window.clearInterval(this.driveTimer)
    this.stopDebugTimer()
    this.driveTimer = undefined
  }

  /**
   * 开关调试信息输出。overlay 显示时才需要每 500ms 构造 snapshot，
   * 隐藏时（默认）完全停掉这个计时器。
   */
  setDebugEnabled(enabled: boolean): void {
    if (enabled === this.debugEnabled) return
    this.debugEnabled = enabled
    if (enabled) {
      this.emitDebug() // 立即刷新一次，避免开启后要等一个周期
      this.startDebugTimer()
    } else {
      this.stopDebugTimer()
    }
  }

  private startDebugTimer(): void {
    if (this.debugTimer !== undefined) return
    const debugTickMs = this.opts.debugTickMs ?? 500
    this.debugTimer = window.setInterval(() => this.emitDebug(), debugTickMs)
  }

  private stopDebugTimer(): void {
    if (this.debugTimer !== undefined) window.clearInterval(this.debugTimer)
    this.debugTimer = undefined
  }

  /* ---------- 外部事件 ---------- */

  /** 当前播放项已结束（外层 video 'ended' 事件，或 loop 上限到了） */
  onPlaybackEnded(): void {
    if (this.current.kind === 'bridge') {
      // 桥接片段播完 → 进入它的目标动作
      const next = this.current.thenAction
      if (this.hasClip(next)) this.transitionTo({ kind: 'action', action: next })
      else this.pickAndPlayNext()
      return
    }
    if (this.returnToIdle) {
      this.returnToIdle = false
      this.activeTriggerPriority = 0
      const idle = getActionById(INITIAL_ACTION_ID)!
      if (this.hasClip(idle)) {
        this.transitionTo({ kind: 'action', action: idle })
        return
      }
    }
    this.pickAndPlayNext()
  }

  /** Re-resolve the current clip after replacing, deleting or failing to decode it. */
  refreshClip(id: string): void {
    const item = this.current
    const clip = item.kind === 'action' ? item.action : item.bridge
    if (clip.id !== id) return
    if (this.hasClip(clip)) this.events.onPlay(item)
    else this.onPlaybackEnded()
  }

  private hasClip(item: Action | Bridge): boolean {
    return this.opts.hasClip?.(item) ?? hasBuiltinClip(item.clip)
  }

  /** 用户点击 */
  onClick(): void {
    this.lastInteractionAt = Date.now()
    this.fireTrigger('click')
  }

  /** 鼠标位置变化（外层做距离判断后告诉我们近/远） */
  onMouseProximity(near: boolean): void {
    if (near && !this.mouseNearby) this.fireTrigger('mouse_near')
    this.mouseNearby = near
  }

  /** 切换性格 */
  setPersonality(id: string): void {
    this.personality = getPersonality(id)
  }

  /* ---------- 内部循环 ---------- */

  private driveTick(): void {
    const ctx = this.collectContext()
    this.drive = tickDrive(this.drive, ctx)

    // 长时间空闲触发"困倦"
    if (ctx.msSinceLastInteraction > 5 * 60 * 1000) {
      this.fireTrigger('idle_timeout')
    }

    // 当前是循环动作但超过最大停留时间 → 强制选下一个
    if (this.current.kind === 'action') {
      const a = this.current.action
      if (a.loop && a.maxDuration !== undefined) {
        const elapsed = (Date.now() - this.currentStartedAt) / 1000
        if (elapsed >= a.maxDuration) this.pickAndPlayNext()
      }
    }
  }

  private collectContext(): TickContext {
    const now = Date.now()
    return {
      msSinceLastInteraction: now - this.lastInteractionAt,
      mouseNearby: this.mouseNearby,
      justInteracted: now - this.lastInteractionAt < 1500,
      hourOfDay: new Date().getHours(),
    }
  }

  /* ---------- 触发器处理 ---------- */

  private fireTrigger(event: Trigger['event']): void {
    const t = TRIGGERS.find(x => x.event === event)
    if (!t) return
    if (t.priority < this.activeTriggerPriority) return
    this.triggerQueue.push(t)
    this.consumeTriggers()
  }

  private consumeTriggers(): void {
    while (this.triggerQueue.length > 0) {
      // 按优先级排序，取最高
      this.triggerQueue.sort((a, b) => b.priority - a.priority)
      const t = this.triggerQueue.shift()!
      if (!this.shouldHandleTrigger(t)) continue
      this.applyTrigger(t)
      return
    }
  }

  private shouldHandleTrigger(t: Trigger): boolean {
    // 当前在深睡且触发器不能打断 → 跳过
    if (this.current.kind === 'action') {
      const inDeepSleep = this.current.action.id === 'sleep_loop'
      if (inDeepSleep && !t.canInterruptSleep) return false
    }
    return true
  }

  private applyTrigger(t: Trigger): void {
    let target = t.forceAction ? getActionById(t.forceAction) : undefined
    if (target && !this.hasClip(target)) target = undefined
    if (!target && t.forceCategory) {
      const pool = ACTIONS.filter(a => a.category === t.forceCategory && this.hasClip(a))
      target = weightedPick(pool, a => this.actionWeight(a))
    }
    if (!target && t.event === 'click') target = getActionById('look_at_user')
    if (!target && t.event === 'idle_timeout') target = getActionById(INITIAL_ACTION_ID)
    if (!target || !this.hasClip(target)) return
    if (t.event === 'idle_timeout') {
      const action = this.current.kind === 'action' ? this.current.action : this.current.thenAction
      if (action.category === 'sleepy' || action.id === target.id) return
    }
    this.activeTriggerPriority = t.priority
    this.returnToIdle = t.event === 'click'
    this.transitionTo({ kind: 'action', action: target })
  }

  /* ---------- 动作选择 ---------- */

  private pickAndPlayNext(): void {
    // 普通切换时把"激活触发器优先级"清零
    this.activeTriggerPriority = 0

    const next = this.pickNextAction()
    if (!next) return
    this.transitionTo({ kind: 'action', action: next })
  }

  private pickNextAction(): Action | undefined {
    const available = ACTIONS.filter(a => a.weight > 0 && this.hasClip(a))
    if (
      Date.now() - this.lastInteractionAt > 5 * 60 * 1000 &&
      !available.some(a => a.category === 'sleepy')
    ) {
      const idle = available.find(a => a.id === INITIAL_ACTION_ID)
      if (idle) return idle
    }
    const baseWeights = deriveModeWeights(this.drive)
    const bias = this.personality.modeBias
    const finalWeights: ModeWeights = {
      active: baseWeights.active * bias.active,
      calm: baseWeights.calm * bias.calm,
      sleepy: baseWeights.sleepy * bias.sleepy,
    }

    const currentActionId = this.current.kind === 'action' ? this.current.action.id : undefined

    // 抽样可能选到一个"空池"的 category（素材未齐时常见）。
    // 先尝试加权抽样，若池空则把该 category 权重清零后重抽，避免卡住。
    const categories: Category[] = ['active', 'calm', 'sleepy']
    for (let i = 0; i < categories.length; i++) {
      const category = weightedPick(categories, c => finalWeights[c])
      if (!category) break

      const pool = available.filter(a => a.category === category && a.id !== currentActionId)
      if (pool.length > 0) {
        return weightedPick(pool, a => this.actionWeight(a))
      }
      // 这个 category 没可选 → 清零权重，下一轮重抽
      finalWeights[category] = 0
    }

    // 兜底：所有 category 都没有可选动作（极少出现），允许复用当前 action
    return weightedPick(available, a => this.actionWeight(a))
  }

  private actionWeight(a: Action): number {
    const bias = this.personality.actionBias[a.id] ?? 1
    return a.weight * bias
  }

  /* ---------- 切换执行 ---------- */

  private transitionTo(target: PlayingItem): void {
    const fromPose = this.currentEndPose()
    const toPose = this.itemStartPose(target)

    if (fromPose !== toPose) {
      const bridge = findBridge(fromPose, toPose)
      if (bridge && this.hasClip(bridge) && target.kind === 'action') {
        // 插入桥接片段，等播完后接到目标动作
        const bridgeItem: PlayingItem = {
          kind: 'bridge',
          bridge,
          thenAction: target.action,
        }
        this.commit(bridgeItem)
        return
      }
      // 没找到 bridge 就硬切（视觉上会有跳变，提示需要补素材）
      console.warn(`[StateMachine] no bridge found ${fromPose} -> ${toPose}, hard cut`)
    }

    this.commit(target)
  }

  private commit(item: PlayingItem): void {
    this.current = item
    this.currentStartedAt = Date.now()
    this.events.onPlay(item)
  }

  private currentEndPose(): AnchorPose {
    return this.current.kind === 'action'
      ? this.current.action.endPose
      : this.current.bridge.endPose
  }

  private itemStartPose(item: PlayingItem): AnchorPose {
    return item.kind === 'action' ? item.action.startPose : item.bridge.startPose
  }

  /* ---------- 调试 ---------- */

  private emitDebug(): void {
    if (!this.events.onDebug) return
    this.events.onDebug({
      drive: { ...this.drive },
      modeWeights: deriveModeWeights(this.drive),
      current: this.current,
      personalityId: this.personality.id,
      pendingTriggers: this.triggerQueue.length,
    })
  }
}
