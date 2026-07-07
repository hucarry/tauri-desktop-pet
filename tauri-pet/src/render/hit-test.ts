import { invoke } from '@tauri-apps/api/core'
import { setCursorPassthrough } from '@ipc/tauri-bridge'

/**
 * 命中测试：让鼠标在猫"实体范围"上正常工作，
 * 在透明区域穿透到下层桌面。
 *
 * 核心思路：
 *   - 定时从后端拿"鼠标相对窗口客户区"的坐标 + 窗口尺寸
 *     （后端用 GetCursorPos，即便窗口正处于 ignore_cursor_events 也能拿到全局坐标）
 *   - 把当前 video 帧画到一个小 offscreen canvas
 *   - 查询鼠标位置对应像素的 alpha
 *   - alpha < 阈值 → 切到穿透；否则切回非穿透
 *
 * 自适应频率（省 CPU）：
 *   桌宠大部分时间静止、鼠标在别处，没必要高频轮询。
 *   - 光标靠近窗口（距边缘 < nearMargin）→ 用 intervalMs（默认 80ms）精确判断穿透
 *   - 光标远离 → 降到 idleIntervalMs（默认 300ms），减少后端调用与 IPC 开销
 *   接近检测本身由 input.ts 的 DOM mousemove 负责，与此频率无关，
 *   因此降频不影响猫对鼠标靠近的反应。
 *
 * 性能：drawImage 到 192×108 canvas + 1px getImageData，
 *      整体每 tick < 2ms，CPU 可忽略；降频后远离时开销再降约 3.75x。
 */

interface CursorInWindow {
  x: number
  y: number
  w: number
  h: number
}

export interface HitTestOptions {
  /** 光标靠近时的检测间隔（ms），默认 80 */
  intervalMs?: number
  /** 光标远离时的检测间隔（ms），默认 300 */
  idleIntervalMs?: number
  /** 判定"靠近"的边距（CSS px）：光标距窗口边缘 < 此值算靠近，默认 160 */
  nearMargin?: number
  /** alpha < 此值视为透明（0-255）；默认 32 */
  alphaThreshold?: number
  /** 离屏采样 canvas 尺寸 */
  sampleWidth?: number
  sampleHeight?: number
}

export class HitTest {
  private timer: number | undefined
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private currentPassthrough = false
  private paused = false
  private running = false

  constructor(
    private video: HTMLVideoElement,
    private opts: HitTestOptions = {},
  ) {
    this.canvas = document.createElement('canvas')
    this.canvas.width = opts.sampleWidth ?? 192
    this.canvas.height = opts.sampleHeight ?? 108
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('hit-test: failed to get 2d context')
    this.ctx = ctx
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.scheduleNext(0) // 首次立即
  }

  /** 安排下一次 tick，用递归 setTimeout 以支持动态间隔 */
  private scheduleNext(delay: number): void {
    if (!this.running) return
    this.timer = window.setTimeout(() => {
      void this.tick()
    }, delay)
  }

  stop(): void {
    this.running = false
    if (this.timer !== undefined) window.clearTimeout(this.timer)
    this.timer = undefined
    this.paused = false
    if (this.currentPassthrough) {
      void setCursorPassthrough(false)
      this.currentPassthrough = false
    }
  }

  /**
   * 暂停命中测试（拖拽期间、或窗口隐藏时调用）。
   * 强制关闭穿透，确保窗口持续接收鼠标事件，不会被 tick 打断拖拽。
   * 轮询循环保持存活（低频空转），resume 后无需重启。
   */
  pause(): void {
    this.paused = true
    if (this.currentPassthrough) {
      this.currentPassthrough = false
      void setCursorPassthrough(false)
    }
  }

  /** 恢复命中测试（拖拽结束、或窗口重新显示后调用） */
  resume(): void {
    this.paused = false
  }

  private async tick(): Promise<void> {
    if (!this.running) return

    // 暂停期间不做命中判断，但保持低频轮询循环存活
    if (this.paused) {
      this.scheduleNext(this.opts.idleIntervalMs ?? 300)
      return
    }

    const fastMs = this.opts.intervalMs ?? 80
    const idleMs = this.opts.idleIntervalMs ?? 300
    let delay = fastMs
    try {
      const cur = await invoke<CursorInWindow>('get_cursor_in_window')
      // await 期间可能被 stop()/pause()（拖拽或窗口隐藏）打断，
      // 此时不能再翻转穿透状态，否则会打断拖拽或误开穿透。
      if (!this.running) return
      if (this.paused) {
        this.scheduleNext(idleMs)
        return
      }
      const passthrough = this.computePassthrough(cur)
      await this.setPassthrough(passthrough)
      // 光标靠近窗口 → 高频；远离 → 降频省 CPU
      delay = this.isCursorNear(cur) ? fastMs : idleMs
    } catch (err) {
      // 命令失败时保持非穿透，避免窗口"消失"
      console.warn('[hit-test] tick failed:', err)
      await this.setPassthrough(false)
    }
    this.scheduleNext(delay)
  }

  /** 光标是否靠近窗口（用于决定下次轮询频率）。基于光标到窗口矩形边缘的距离。 */
  private isCursorNear(cur: CursorInWindow): boolean {
    const { x, y, w, h } = cur
    const margin = this.opts.nearMargin ?? 160
    const dx = x < 0 ? -x : x > w ? x - w : 0
    const dy = y < 0 ? -y : y > h ? y - h : 0
    return Math.hypot(dx, dy) <= margin
  }

  private computePassthrough(cur: CursorInWindow): boolean {
    const { x, y, w, h } = cur

    // 鼠标不在窗口内 → 不穿透（保证下次回来能交互）
    if (x < 0 || y < 0 || x >= w || y >= h) return false

    // 当前 video 是否就绪。video 出错或未加载时，整窗保持非穿透避免"消失"
    const videoVisible = this.video.style.display !== 'none' && this.video.readyState >= 2
    if (!videoVisible) return false

    // 把 video 当前帧画到小 canvas，查 alpha
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    try {
      this.ctx.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height)
    } catch {
      return false
    }

    const cx = Math.max(0, Math.min(this.canvas.width - 1, Math.floor((x / w) * this.canvas.width)))
    const cy = Math.max(
      0,
      Math.min(this.canvas.height - 1, Math.floor((y / h) * this.canvas.height)),
    )
    const data = this.ctx.getImageData(cx, cy, 1, 1).data
    const alpha = data[3] ?? 0

    const threshold = this.opts.alphaThreshold ?? 32
    return alpha < threshold
  }

  private async setPassthrough(value: boolean): Promise<void> {
    if (value === this.currentPassthrough) return
    this.currentPassthrough = value
    await setCursorPassthrough(value)
  }
}
