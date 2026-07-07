import { describe, expect, it } from 'vitest'
import { deriveModeWeights, INITIAL_DRIVE, tickDrive } from '../drive'
import type { TickContext } from '../types'

describe('deriveModeWeights', () => {
  it('makes active highest when energy is full', () => {
    const weights = deriveModeWeights({ energy: 100, curiosity: 50, mood: 50 })
    expect(weights.active).toBeGreaterThan(weights.calm)
    expect(weights.active).toBeGreaterThan(weights.sleepy)
  })

  it('makes sleepy highest when energy is empty', () => {
    const weights = deriveModeWeights({ energy: 0, curiosity: 50, mood: 50 })
    expect(weights.sleepy).toBeGreaterThan(weights.calm)
    expect(weights.sleepy).toBeGreaterThan(weights.active)
  })

  it('makes calm highest around medium energy', () => {
    const weights = deriveModeWeights({ energy: 50, curiosity: 50, mood: 50 })
    expect(weights.calm).toBeGreaterThanOrEqual(weights.active)
    expect(weights.calm).toBeGreaterThanOrEqual(weights.sleepy)
  })
})

describe('tickDrive', () => {
  const baseCtx: TickContext = {
    msSinceLastInteraction: 1000,
    mouseNearby: false,
    justInteracted: false,
    hourOfDay: 14,
  }

  it('raises energy when the user just interacted', () => {
    const drive = tickDrive(INITIAL_DRIVE, { ...baseCtx, justInteracted: true })
    expect(drive.energy).toBeGreaterThan(INITIAL_DRIVE.energy)
  })

  it('slowly lowers energy without interaction', () => {
    const drive = tickDrive(INITIAL_DRIVE, baseCtx)
    expect(drive.energy).toBeLessThan(INITIAL_DRIVE.energy)
  })

  it('lowers energy faster at night', () => {
    const day = tickDrive(INITIAL_DRIVE, { ...baseCtx, hourOfDay: 14 })
    const night = tickDrive(INITIAL_DRIVE, { ...baseCtx, hourOfDay: 23 })
    expect(night.energy).toBeLessThan(day.energy)
  })

  it('raises curiosity when the mouse is nearby', () => {
    const far = tickDrive(INITIAL_DRIVE, baseCtx)
    const near = tickDrive(INITIAL_DRIVE, { ...baseCtx, mouseNearby: true })
    expect(near.curiosity).toBeGreaterThan(far.curiosity)
  })

  it('clamps drive values to 0-100', () => {
    const drive = tickDrive(
      { energy: 100, curiosity: 100, mood: 100 },
      { ...baseCtx, mouseNearby: true, justInteracted: true },
    )
    expect(drive.energy).toBeLessThanOrEqual(100)
    expect(drive.curiosity).toBeLessThanOrEqual(100)
    expect(drive.mood).toBeLessThanOrEqual(100)
  })
})
