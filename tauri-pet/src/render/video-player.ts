/**
 * 视频播放器渲染层。
 *
 * 职责：
 *   - 把状态机交付的 PlayingItem 落到 <video> 元素上
 *   - 监听 'ended' / 'error' 事件回调上层
 *   - 通知上层跳过无法解码的素材
 *
 * 不负责：决策（属于状态机）。
 */

export interface VideoPlayerCallbacks {
  /** 视频自然结束（loop=false 时）或加载失败时通知状态机 */
  onEnded: () => void
  onError: (src: string) => void
}

export class VideoPlayer {
  private currentSrc = ''
  /** 最近一次 play() 请求的素材（挂起期间只记录，恢复时应用） */
  private desiredSrc = ''
  private desiredLoop = false
  /** 窗口隐藏时挂起：暂停解码、释放缓冲，不再处理 play() */
  private suspended = false

  constructor(
    private videoEl: HTMLVideoElement,
    private callbacks: VideoPlayerCallbacks,
  ) {
    this.videoEl.addEventListener('ended', () => {
      if (!this.suspended && this.videoEl.ended) this.callbacks.onEnded()
    })
    this.videoEl.addEventListener('error', () => {
      if (!this.suspended && this.videoEl.error && this.currentSrc) {
        this.callbacks.onError(this.currentSrc)
      }
    })
  }

  play(clip: string, loop: boolean): void {
    // 记录期望素材：即便当前挂起，也要留着恢复时用
    this.desiredSrc = clip
    this.desiredLoop = loop

    // 挂起（窗口隐藏）期间不触碰 video，避免恢复解码
    if (this.suspended) return

    this.setSource(clip, loop)
  }

  /**
   * 挂起解码：窗口被隐藏时调用。
   * 暂停播放并清空 src 释放 GPU 帧缓冲，让 WebView2 GPU 进程回收内存。
   * 状态机继续在后台跑（下一个动作会记进 desiredSrc），恢复时无缝接上。
   */
  suspend(): void {
    if (this.suspended) return
    this.suspended = true
    this.videoEl.pause()
    // 置空 src 让解码器彻底释放已解码帧；removeAttribute 比赋 '' 更干净
    this.videoEl.removeAttribute('src')
    this.videoEl.load()
    // currentSrc 清零，恢复时 setSource 才会真正重新加载
    this.currentSrc = ''
  }

  /** 恢复解码：窗口重新显示时调用，接上挂起前记录的期望素材。 */
  resume(): void {
    if (!this.suspended) return
    this.suspended = false
    if (this.desiredSrc) {
      this.setSource(this.desiredSrc, this.desiredLoop)
    }
  }

  private setSource(src: string, loop: boolean): void {
    if (this.currentSrc === src) {
      // 同一文件不重新加载，但要确保播放
      this.videoEl.loop = loop
      if (!loop) this.videoEl.currentTime = 0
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
