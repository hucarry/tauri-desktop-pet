import type { PlayingItem } from '@pet/state-machine'

/**
 * 视频播放器渲染层。
 *
 * 职责：
 *   - 把状态机交付的 PlayingItem 落到 <video> 元素上
 *   - 监听 'ended' / 'error' 事件回调上层
 *   - 加载失败时隐藏 video，仍调 onEnded 让状态机继续切下一个，避免卡死
 *
 * 不负责：决策（属于状态机）。
 */

export interface VideoPlayerCallbacks {
  /** 视频自然结束（loop=false 时）或加载失败时通知状态机 */
  onEnded: () => void
}

export class VideoPlayer {
  private currentSrc = ''

  constructor(
    private videoEl: HTMLVideoElement,
    private callbacks: VideoPlayerCallbacks,
  ) {
    this.videoEl.addEventListener('ended', () => this.callbacks.onEnded())
    this.videoEl.addEventListener('error', () => {
      console.warn('[VideoPlayer] error loading', this.currentSrc)
      this.videoEl.style.display = 'none'
      // 给状态机一个继续的机会，避免卡死
      window.setTimeout(() => this.callbacks.onEnded(), 1500)
    })
  }

  /** 切到指定播放项 */
  play(item: PlayingItem): void {
    const clip = item.kind === 'action' ? item.action.clip : item.bridge.clip
    const loop = item.kind === 'action' ? item.action.loop : false
    this.setSource(clip, loop)
  }

  private setSource(src: string, loop: boolean): void {
    if (this.currentSrc === src) {
      // 同一文件不重新加载，但要确保播放
      this.videoEl.loop = loop
      void this.videoEl.play().catch(() => {})
      return
    }
    this.currentSrc = src
    this.videoEl.loop = loop
    this.videoEl.src = src
    this.videoEl.style.display = 'block'
    void this.videoEl.play().catch(() => {
      // 自动播放被拒（罕见，因为我们 muted）→ 下一次用户互动后会成功
    })
  }
}
