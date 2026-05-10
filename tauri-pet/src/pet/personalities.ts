import type { Personality } from './types'

/**
 * 性格预设：通过 modeBias / actionBias 乘子修改默认权重。
 *
 * 抽样时：finalWeight = baseWeight * (actionBias[id] ?? 1)
 *         finalModeWeight = baseModeWeight * modeBias[category]
 */
export const PERSONALITIES: readonly Personality[] = [
  {
    id: 'lazy',
    name: '懒猫',
    modeBias: { active: 0.4, calm: 1.0, sleepy: 1.6 },
    actionBias: {
      sleep_loop: 2.0,
      doze: 1.5,
      idle_lay_loop: 1.5,
    },
  },
  {
    id: 'curious',
    name: '好奇',
    modeBias: { active: 1.6, calm: 1.0, sleepy: 0.5 },
    actionBias: {
      look_around: 2.0,
      walk_step: 1.5,
      stand_idle: 1.3,
    },
  },
  {
    id: 'aloof',
    name: '高冷',
    modeBias: { active: 0.7, calm: 1.5, sleepy: 0.8 },
    actionBias: {
      idle_sit_loop: 2.0,
      look_around: 1.5,
    },
  },
] as const

export const DEFAULT_PERSONALITY_ID = 'lazy'

export function getPersonality(id: string): Personality {
  return (
    PERSONALITIES.find(p => p.id === id) ??
    PERSONALITIES.find(p => p.id === DEFAULT_PERSONALITY_ID)!
  )
}
