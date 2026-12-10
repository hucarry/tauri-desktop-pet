import { describe, expect, it, vi } from 'vitest'
import { VideoPlayer } from '../video-player'

function createMockVideo() {
  const listeners = new Map<string, () => void>()
  const video = {
    src: '',
    loop: false,
    currentTime: 0,
    ended: false,
    error: null as object | null,
    style: { display: '' },
    addEventListener: vi.fn((event: string, cb: () => void) => {
      listeners.set(event, cb)
    }),
    pause: vi.fn(),
    removeAttribute: vi.fn((attr: string) => {
      if (attr === 'src') video.src = ''
    }),
    load: vi.fn(),
    play: vi.fn(() => Promise.resolve()),
    trigger(event: string) {
      listeners.get(event)?.()
    },
  }
  return video
}

describe('VideoPlayer', () => {
  it('suspend 清空缓冲，期间的 play 只记录并在 resume 后恢复最新素材', () => {
    const video = createMockVideo()
    const onEnded = vi.fn()
    const onError = vi.fn()
    const player = new VideoPlayer(video as unknown as HTMLVideoElement, { onEnded, onError })

    player.play('/assets/clips/idle_sit_loop.webm', true)
    expect(video.src).toBe('/assets/clips/idle_sit_loop.webm')
    expect(video.loop).toBe(true)

    player.suspend()
    expect(video.pause).toHaveBeenCalledTimes(1)
    expect(video.removeAttribute).toHaveBeenCalledWith('src')
    expect(video.load).toHaveBeenCalledTimes(1)

    // 挂起期间不直接加载，但记录最新期望素材
    player.play('/assets/clips/lick_paw.webm', false)
    expect(video.src).toBe('')

    // 挂起期间忽略 ended/error 事件
    video.ended = true
    video.trigger('ended')
    expect(onEnded).not.toHaveBeenCalled()

    // 恢复后自动加载挂起期间请求的最新素材
    player.resume()
    expect(video.src).toBe('/assets/clips/lick_paw.webm')
    expect(video.loop).toBe(false)
  })

  it('非挂起状态下正确转发 ended 与 error 事件', () => {
    const video = createMockVideo()
    const onEnded = vi.fn()
    const onError = vi.fn()
    const player = new VideoPlayer(video as unknown as HTMLVideoElement, { onEnded, onError })

    player.play('/assets/clips/lick_paw.webm', false)
    video.ended = true
    video.trigger('ended')
    expect(onEnded).toHaveBeenCalledTimes(1)

    video.error = { code: 4 }
    video.trigger('error')
    expect(onError).toHaveBeenCalledWith('/assets/clips/lick_paw.webm')
  })
})
