import { describe, expect, it } from 'vitest'
import { getActionById } from '../actions'

describe('getActionById', () => {
  it('finds a known action', () => {
    expect(getActionById('idle_sit_loop')?.id).toBe('idle_sit_loop')
  })

  it('returns undefined for an unknown action', () => {
    expect(getActionById('missing_action')).toBeUndefined()
  })
})
