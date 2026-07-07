import { describe, expect, it } from 'vitest'
import { findBridge } from '../bridges'

describe('findBridge', () => {
  it('finds a direct sit to lay bridge', () => {
    const bridge = findBridge('sit', 'lay')
    expect(bridge).toBeDefined()
    expect(bridge?.id).toBe('sit_to_lay')
  })

  it('returns undefined for the same pose', () => {
    expect(findBridge('sit', 'sit')).toBeUndefined()
  })

  it('returns undefined when there is no direct bridge', () => {
    expect(findBridge('sit', 'curl')).toBeUndefined()
  })
})
