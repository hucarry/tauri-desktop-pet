import { getCurrentWindow, PhysicalPosition, primaryMonitor } from '@tauri-apps/api/window'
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

  // 物理像素缓存，避免每帧都触发异步跨端查询
  private screenWidth = 1920
  private scaleFactor = 1
  private windowWidth = 213

  constructor() {
    this.initScreenSize().catch(err => {
      console.warn('[WalkDriver] failed to initialize screen size:', err)
    })
  }

  /**
   * 初始化屏幕尺寸与窗口物理大小
   */
  private async initScreenSize(): Promise<void> {
    try {
      const win = getCurrentWindow()
      this.scaleFactor = await win.scaleFactor()
      
      const monitor = await primaryMonitor()
      if (monitor) {
        this.screenWidth = monitor.size.width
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
    this.animId = requestAnimationFrame(t => this.tick(t))
  }

  private stop(): void {
    this.active = false
    if (this.animId !== null) {
      cancelAnimationFrame(this.animId)
      this.animId = null
    }
  }

  private async tick(time: number): Promise<void> {
    if (!this.active) return

    const dt = (time - this.lastTime) / 1000 // 单位秒
    this.lastTime = time

    const win = getCurrentWindow()
    try {
      const pos = await win.outerPosition()
      let curX = pos.x
      const curY = pos.y

      // 水平位移
      curX += this.direction * this.speed * dt

      // 安全越界防碰撞阈值
      const margin = 10 * this.scaleFactor
      const maxLeft = margin
      const maxRight = this.screenWidth - this.windowWidth - margin

      if (curX <= maxLeft) {
        curX = maxLeft
        this.direction = 1 // 碰左壁向右调头
      } else if (curX >= maxRight) {
        curX = maxRight
        this.direction = -1 // 碰右壁向左调头
      }

      await win.setPosition(new PhysicalPosition(Math.round(curX), Math.round(curY)))
    } catch (err) {
      console.warn('[WalkDriver] setPosition failed:', err)
    }

    if (this.active) {
      this.animId = requestAnimationFrame(t => this.tick(t))
    }
  }
}
