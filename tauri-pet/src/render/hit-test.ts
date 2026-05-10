import { invoke } from '@tauri-apps/api/core'
import { setCursorPassthrough } from '@ipc/tauri-bridge'

/**
 * 命中测试：让鼠标在猫"实体范围"上正常工作，
 * 在透明区域穿透到下层桌面。
 *
 * 核心思路：
 *   - 定时（默认 80ms）从后端拿"鼠标相对窗口客户区"的坐标
 *     （后端用 GetCursorPos，即便窗口正处于 ignore_cursor_events 也能拿到）
 *   - 把当前 video 帧画到一个小 offscreen canvas
 *   - 查询鼠标位置对应像素的 alpha
 *   - alpha < 阈值 → 切到穿透；否则切回非穿透
 *
 * 性能：drawImage 到 192×108 canvas + 1px getImageData，
 *      整体每 tick < 2ms，CPU 可忽略。
 */

interface CursorInWindow {
  x: number
  y: number
  w: number
  h: number
}

export interface HitTestOptions {
  /** 检测间隔（ms），默认 80 */
  intervalMs?: number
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
  private inFlight = false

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
    const interval = this.opts.intervalMs ?? 80
    this.timer = window.setInterval(() => {
      void this.tick()
    }, interval)
  }

  stop(): void {
    if (this.timer !== undefined) window.clearInterval(this.timer)
    this.timer = undefined
    if (this.currentPassthrough) {
      void setCursorPassthrough(false)
      this.currentPassthrough = false
    }
  }

  private async tick(): Promise<void> {
    if (this.inFlight) return
    this.inFlight = true
    try {
      const cur = await invoke<CursorInWindow>('get_cursor_in_window')
      const passthrough = this.computePassthrough(cur)
      await this.setPassthrough(passthrough)
    } catch (err) {
      // 命令失败时保持非穿透，避免窗口"消失"
      console.warn('[hit-test] tick failed:', err)
      await this.setPassthrough(false)
    } finally {
      this.inFlight = false
    }
  }

  private computePassthrough(cur: CursorInWindow): boolean {
    const { x, y, w, h } = cur

    // 鼠标不在窗口内 → 不穿透（保证下次回来能交互）
    if (x < 0 || y < 0 || x >= w || y >= h) return false

    // 当前 video 是否就绪。video 出错或未加载时，整窗保持非穿透避免"消失"
    const videoVisible =
      this.video.style.display !== 'none' && this.video.readyState >= 2
    if (!videoVisible) return false

    // 把 video 当前帧画到小 canvas，查 alpha
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    try {
      this.ctx.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height)
    } catch {
      return false
    }

    const cx = Math.max(0, Math.min(this.canvas.width - 1,
      Math.floor((x / w) * this.canvas.width)))
    const cy = Math.max(0, Math.min(this.canvas.height - 1,
      Math.floor((y / h) * this.canvas.height)))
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
