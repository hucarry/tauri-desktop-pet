import { describe, expect, it } from 'vitest'
import { DEFAULT_PERSONALITY_ID, getPersonality } from '../personalities'

describe('getPersonality', () => {
  it('finds a known personality', () => {
    expect(getPersonality('curious').id).toBe('curious')
  })

  it('falls back to the default personality', () => {
    expect(getPersonality('unknown').id).toBe(DEFAULT_PERSONALITY_ID)
  })
})
