import { afterEach, describe, expect, it, vi } from 'vitest'
import { PetStateMachine, weightedPick, type PlayingItem } from '../state-machine'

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
    expect(weightedPick(['zero', 'positive'], item => (item === 'zero' ? 0 : 1))).toBe('positive')
    vi.restoreAllMocks()
  })
})

describe('pet interactions and available clips', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  function start(clips?: Set<string>) {
    vi.useFakeTimers()
    vi.stubGlobal('window', globalThis)
    const history: string[] = []
    const sm = new PetStateMachine(
      {
        onPlay: (item: PlayingItem) =>
          history.push(item.kind === 'action' ? item.action.id : item.bridge.id),
      },
      clips ? { hasClip: item => clips.has(item.id) } : {},
    )
    sm.start()
    return { sm, history }
  }

  it('uses the shipped look clip on approach, licks on click, then sits', () => {
    const { sm, history } = start()
    sm.onMouseProximity(true)
    sm.onClick()
    sm.onPlaybackEnded()
    expect(history).toEqual(['idle_sit_loop', 'look_at_user', 'lick_paw', 'idle_sit_loop'])
    for (let i = 0; i < 25; i++) sm.onPlaybackEnded()
    expect(history.slice(4).every(id => ['idle_sit_loop', 'lick_paw'].includes(id))).toBe(true)
  })

  it('skips missing forced actions, holds idle without sleep clips and accepts new uploads', () => {
    const clips = new Set(['idle_sit_loop'])
    const { sm, history } = start(clips)
    sm.onClick()
    sm.onMouseProximity(true)
    vi.advanceTimersByTime(305_000)
    expect(new Set(history)).toEqual(new Set(['idle_sit_loop']))
    clips.add('doze')
    vi.advanceTimersByTime(1_000)
    expect(history.at(-1)).toBe('doze')
    const count = history.length
    vi.advanceTimersByTime(3_000)
    expect(history).toHaveLength(count)
    clips.delete('doze')
    sm.refreshClip('doze')
    expect(history.at(-1)).toBe('idle_sit_loop')
    expect(history).not.toContain('sit_to_lay')
  })

  it('allows a supplied bridge and skips its target if removed during the transition', () => {
    const clips = new Set(['idle_sit_loop', 'doze', 'sit_to_lay'])
    const { sm, history } = start(clips)
    vi.setSystemTime(Date.now() + 301_000)
    vi.advanceTimersByTime(1_000)
    expect(history.at(-1)).toBe('sit_to_lay')
    clips.delete('doze')
    sm.onPlaybackEnded()
    expect(history.at(-1)).toBe('idle_sit_loop')
  })
})
