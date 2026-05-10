/**
 * 状态机共享类型定义。
 *
 * 三层架构：
 *   Drive  (隐藏参数，慢 tick)  →  Mode (情绪类别)  →  Action (具体视频片段)
 */

/** 活力模式（顶层情绪） */
export type Category = 'active' | 'calm' | 'sleepy'

/** 锚点姿势：所有动作必须从其中一个开始/结束，否则切换会跳变 */
export type AnchorPose = 'sit' | 'lay' | 'curl' | 'stand'

/** 一个具体动作 = 一段视频片段 + 调度元数据 */
export interface Action {
  /** 唯一 id，例如 'idle_sit_loop' */
  id: string
  /** 视频文件相对路径，例如 'assets/clips/idle_sit.webm' */
  clip: string
  /** 所属类别 */
  category: Category
  /** 是否循环播放 */
  loop: boolean
  /** 该动作开始时的姿势（必须匹配上一动作的 endPose 才能直连） */
  startPose: AnchorPose
  /** 该动作结束时的姿势 */
  endPose: AnchorPose
  /** 同 category 内被抽中的权重（>0） */
  weight: number
  /** 循环动作至少停留秒数 */
  minDuration?: number
  /** 强制结束的最长秒数（防止卡死） */
  maxDuration?: number
}

/** 过渡片段（bridge）：从一个锚点姿势切到另一个的"接缝动作" */
export interface Bridge {
  id: string
  clip: string
  startPose: AnchorPose
  endPose: AnchorPose
}

/** 隐藏参数：决定情绪走向 */
export interface Drive {
  /** 0-100，高 → active 多，低 → sleepy 多 */
  energy: number
  /** 0-100，互动后上升，决定关注用户的概率 */
  curiosity: number
  /** 0-100，长期心情基调 */
  mood: number
}

/** 情绪权重（三个 category 的相对概率） */
export interface ModeWeights {
  active: number
  calm: number
  sleepy: number
}

/** 触发器事件类型 */
export type TriggerEvent =
  | 'click'
  | 'mouse_near'
  | 'mouse_far'
  | 'idle_timeout'
  | 'tick'

/** 触发器：被某事件激活，可强制切到某动作或某类别 */
export interface Trigger {
  event: TriggerEvent
  /** 优先级，高的可以打断低的 */
  priority: number
  /** 强制切到这个动作 id（优先级高于 forceCategory） */
  forceAction?: string
  /** 强制切到这个 category（按权重在池中抽） */
  forceCategory?: Category
  /** 是否能打断深度睡眠 */
  canInterruptSleep?: boolean
}

/** 状态机 tick 时收集的环境信息 */
export interface TickContext {
  /** 距离上次用户互动的毫秒数 */
  msSinceLastInteraction: number
  /** 鼠标当前是否在猫附近 */
  mouseNearby: boolean
  /** 这一 tick 是否刚发生互动 */
  justInteracted: boolean
  /** 当前小时（0-23），用于昼夜节律 */
  hourOfDay: number
}

/** 性格：通过偏置乘子修改默认权重 */
export interface Personality {
  id: string
  name: string
  /** 三种 mode 的权重乘子 */
  modeBias: ModeWeights
  /** 部分 action 的权重乘子（按 id 查表）*/
  actionBias: Record<string, number>
}
