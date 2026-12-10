import { describe, expect, it } from 'vitest'
import { isCursorNearWindow, mapCursorToSample } from '../hit-test'

describe('isCursorNearWindow', () => {
  const win = { w: 213, h: 160, primaryDown: false }

  it('光标在窗口内部时返回 true', () => {
    expect(isCursorNearWindow({ ...win, x: 100, y: 80 }, 160)).toBe(true)
  })

  it('光标在窗口边缘 margin 范围内返回 true，超出则返回 false', () => {
    expect(isCursorNearWindow({ ...win, x: -100, y: 80 }, 160)).toBe(true)
    expect(isCursorNearWindow({ ...win, x: -161, y: 80 }, 160)).toBe(false)
    expect(isCursorNearWindow({ ...win, x: 213 + 110, y: 160 + 110 }, 160)).toBe(true)
    expect(isCursorNearWindow({ ...win, x: 213 + 120, y: 160 + 120 }, 160)).toBe(false)
  })
})

describe('mapCursorToSample', () => {
  it('同比例窗口中心映射到采样画布中心', () => {
    const sample = mapCursorToSample(100, 75, 200, 150, 960, 720, 192, 108)
    expect(sample).toEqual({ cx: 96, cy: 54 })
  })

  it('宽窗口 letterbox 左右留白返回 null', () => {
    // 窗口 400x150，视频 4:3 居中后占 200x150（x: 100..300）
    expect(mapCursorToSample(50, 75, 400, 150, 960, 720, 192, 108)).toBeNull()
    expect(mapCursorToSample(350, 75, 400, 150, 960, 720, 192, 108)).toBeNull()
    expect(mapCursorToSample(200, 75, 400, 150, 960, 720, 192, 108)).toEqual({ cx: 96, cy: 54 })
  })

  it('尺寸无效时安全返回 null', () => {
    expect(mapCursorToSample(10, 10, 0, 150, 960, 720, 192, 108)).toBeNull()
    expect(mapCursorToSample(10, 10, 200, 150, 0, 720, 192, 108)).toBeNull()
  })
})
