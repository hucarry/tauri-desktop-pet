import type { Drive, ModeWeights, TickContext } from './types'

/** Drive 初始值 */
export const INITIAL_DRIVE: Drive = {
  energy: 60,
  curiosity: 30,
  mood: 60,
}

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v))

/**
 * 每秒 tick 一次，更新 Drive 值。
 * 这里所有"自然衰减"和"互动激励"都是经验数值，后期可调。
 */
export function tickDrive(d: Drive, ctx: TickContext): Drive {
  // 能量：长时间无互动缓慢衰减；夜间衰减更快；互动时回血
  const dayEnergyDrift = ctx.hourOfDay >= 22 || ctx.hourOfDay < 7 ? -0.15 : -0.05
  const interactionBoost = ctx.justInteracted ? 8 : 0

  // 好奇心：自然衰减；鼠标靠近持续涨
  const curiosityDecay = -0.5
  const curiosityBoost = ctx.mouseNearby ? 1.5 : 0

  // 心情：长时间无互动缓慢下降；有互动维持
  const moodDrift = ctx.msSinceLastInteraction > 30 * 60 * 1000 ? -0.02 : 0
  const moodBoost = ctx.justInteracted ? 0.5 : 0

  return {
    energy: clamp(d.energy + dayEnergyDrift + interactionBoost),
    curiosity: clamp(d.curiosity + curiosityDecay + curiosityBoost),
    mood: clamp(d.mood + moodDrift + moodBoost),
  }
}

/**
 * Drive → Mode 权重映射。
 *
 * 思路：
 *   - energy 高 → active 占优
 *   - energy 低 → sleepy 占优
 *   - 中间区间 → calm 占优
 *
 * 不直接二选一，而是给三个 mode 分别打分，让状态机按权重抽样。
 */
export function deriveModeWeights(d: Drive): ModeWeights {
  const e = d.energy
  return {
    // energy 60→100 时 active 从 0 涨到 1
    active: Math.max(0, (e - 60) / 40),
    // energy 0→40 时 sleepy 从 1 降到 0
    sleepy: Math.max(0, (40 - e) / 40),
    // 中段 calm 占优；离 50 越远越低
    calm: 1 - Math.abs(e - 50) / 50,
  }
}
