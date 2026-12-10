import {
  currentMonitor,
  getCurrentWindow,
  PhysicalPosition,
  primaryMonitor,
} from '@tauri-apps/api/window'
import type { PlayingItem } from '@pet/state-machine'

/**
 * 漫步驱动器（WalkDriver）
 * 职责：
 *   - 当状态机播放 walk_step 时，控制桌宠窗口在屏幕上平滑行走。
 *   - 监听物理屏幕边界，检测碰撞后调头。
 *   - 当切换到其他非移动动作时自动停止。
 */
export class WalkDriver {
  private active = false
  private animId: number | null = null
  private lastTime = 0
  private direction = 1 // 1: 向右, -1: 向左
  private speed = 80 // 每秒移动物理像素

  // 位置更新节流：走路对流畅度不敏感，~30fps 视觉上与 60fps 无差别，省一半 IPC 写入
  private static readonly UPDATE_INTERVAL_MS = 33
  private lastMoveTime = 0

  // 前端自维护的物理坐标：start() 时读一次，之后本地累加，避免每帧读 outerPosition
  private curX = 0
  private curY = 0
  private posReady = false

  // 物理像素缓存，避免每帧都触发异步跨端查询
  private screenLeft = 0
  private screenWidth = 1920
  private scaleFactor = 1
  private windowWidth = 213

  constructor() {
    this.syncMonitorBounds().catch(err => {
      console.warn('[WalkDriver] failed to initialize screen size:', err)
    })
  }

  /**
   * 同步当前所在显示器的物理边界与窗口物理宽度（支持多显示器）
   */
  private async syncMonitorBounds(): Promise<void> {
    try {
      const win = getCurrentWindow()
      const monitor = (await currentMonitor()) ?? (await primaryMonitor())
      if (monitor) {
        this.screenLeft = monitor.position.x
        this.screenWidth = monitor.size.width
        this.scaleFactor = monitor.scaleFactor
      } else {
        this.scaleFactor = await win.scaleFactor()
      }

      const size = await win.innerSize()
      this.windowWidth = size.width
    } catch (err) {
      console.warn('[WalkDriver] error fetching windows sizes:', err)
    }
  }

  /**
   * 动作播放变更时的回调接口
   */
  onPlay(item: PlayingItem): void {
    if (item.kind === 'action' && item.action.id === 'walk_step') {
      this.start()
    } else {
      this.stop()
    }
  }

  private start(): void {
    if (this.active) return
    this.active = true
    // 每次开始走动，随机决定走左还是走右
    this.direction = Math.random() > 0.5 ? 1 : -1
    this.lastTime = performance.now()
    this.lastMoveTime = 0
    // 读一次当前物理位置作为累加起点；期间先按缓存值跑，读到后校正
    this.syncStartPosition().catch(err => {
      console.warn('[WalkDriver] failed to sync start position:', err)
    })
    this.animId = requestAnimationFrame(t => this.tick(t))
  }

  /** 开始走动时读一次当前窗口物理位置与所在显示器边界 */
  private async syncStartPosition(): Promise<void> {
    const win = getCurrentWindow()
    const [pos] = await Promise.all([win.outerPosition(), this.syncMonitorBounds()])
    // 只在仍处于走动、且尚未从本地累加中偏离时采用（避免覆盖已累加的位移）
    if (!this.posReady) {
      this.curX = pos.x
      this.curY = pos.y
      this.posReady = true
    }
  }

  stop(): void {
    this.active = false
    this.posReady = false
    if (this.animId !== null) {
      cancelAnimationFrame(this.animId)
      this.animId = null
    }
  }

  private tick(time: number): void {
    if (!this.active) return

    const dt = (time - this.lastTime) / 1000 // 单位秒
    this.lastTime = time

    // 位置起点还没读到，或本帧未达更新间隔 → 只累加时间，跳过本次写入
    if (!this.posReady) {
      this.animId = requestAnimationFrame(t => this.tick(t))
      return
    }

    // 水平位移（本地累加，不再每帧读后端）
    this.curX += this.direction * this.speed * dt

    // 安全越界防碰撞阈值（支持多显示器偏移）
    const margin = 10 * this.scaleFactor
    const maxLeft = this.screenLeft + margin
    const maxRight = Math.max(
      maxLeft,
      this.screenLeft + this.screenWidth - this.windowWidth - margin,
    )

    if (this.curX <= maxLeft) {
      this.curX = maxLeft
      this.direction = 1 // 碰左壁向右调头
    } else if (this.curX >= maxRight) {
      this.curX = maxRight
      this.direction = -1 // 碰右壁向左调头
    }

    // 节流写入：~30fps 足够平滑，省一半 setPosition IPC
    if (time - this.lastMoveTime >= WalkDriver.UPDATE_INTERVAL_MS) {
      this.lastMoveTime = time
      const win = getCurrentWindow()
      void win
        .setPosition(new PhysicalPosition(Math.round(this.curX), Math.round(this.curY)))
        .catch(err => console.warn('[WalkDriver] setPosition failed:', err))
    }

    if (this.active) {
      this.animId = requestAnimationFrame(t => this.tick(t))
    }
  }
}
