import { describe, expect, it, vi } from 'vitest'
import { weightedPick } from '../state-machine'

describe('weightedPick', () => {
  it('returns undefined for an empty array', () => {
    expect(weightedPick([], () => 1)).toBeUndefined()
  })

  it('returns undefined when all weights are zero', () => {
    expect(weightedPick(['a', 'b'], () => 0)).toBeUndefined()
  })

  it('always returns the only item with positive weight', () => {
    expect(weightedPick(['a'], () => 10)).toBe('a')
  })

  it('skips items with zero weight', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(weightedPick(['zero', 'positive'], item => (item === 'zero' ? 0 : 1))).toBe(
      'positive',
    )
    vi.restoreAllMocks()
  })
})
