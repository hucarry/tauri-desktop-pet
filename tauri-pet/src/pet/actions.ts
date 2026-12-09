import type { Action } from './types'

/**
 * 动作清单 —— 状态机的"动作池"。
 *
 * 拍摄约束（必须遵守）：
 *   1. 每段视频开始时猫处于 startPose，结束时回到 endPose；
 *   2. loop=true 的片段必须头尾同姿，确保循环无跳变；
 *   3. 所有姿势统一使用同一机位（视角/距离/高度），避免切换穿帮。
 */
export const ACTIONS: readonly Action[] = [
  // ===== Calm（中等活力）=====
  {
    id: 'idle_sit_loop',
    clip: '/assets/clips/idle_sit_loop.webm',
    category: 'calm',
    loop: true,
    startPose: 'sit',
    endPose: 'sit',
    weight: 30,
    minDuration: 4,
    maxDuration: 12,
  },
  {
    id: 'idle_lay_loop',
    clip: '/assets/clips/idle_lay_loop.webm',
    category: 'calm',
    loop: true,
    startPose: 'lay',
    endPose: 'lay',
    weight: 18,
    minDuration: 4,
    maxDuration: 15,
  },
  {
    id: 'lick_paw',
    clip: '/assets/clips/lick_paw.webm',
    category: 'calm',
    loop: false,
    startPose: 'sit',
    endPose: 'sit',
    weight: 12,
  },
  {
    id: 'look_around',
    clip: '/assets/clips/look_around.webm',
    category: 'calm',
    loop: false,
    startPose: 'sit',
    endPose: 'sit',
    weight: 10,
  },

  // ===== Active（高活力）=====
  {
    id: 'stand_idle',
    clip: '/assets/clips/stand_idle.webm',
    category: 'active',
    loop: true,
    startPose: 'stand',
    endPose: 'stand',
    weight: 12,
    minDuration: 3,
    maxDuration: 8,
  },
  {
    id: 'walk_step',
    clip: '/assets/clips/walk_step.webm',
    category: 'active',
    loop: false,
    startPose: 'sit',
    endPose: 'sit',
    weight: 15,
  },
  {
    id: 'look_at_user',
    clip: '/assets/clips/look_at_user.webm',
    category: 'active',
    loop: false,
    startPose: 'sit',
    endPose: 'sit',
    weight: 0, // 仅由触发器激活，不参与随机抽样
  },

  // ===== Sleepy（低活力）=====
  {
    id: 'yawn',
    clip: '/assets/clips/yawn.webm',
    category: 'sleepy',
    loop: false,
    startPose: 'sit',
    endPose: 'sit',
    weight: 10,
  },
  {
    id: 'doze',
    clip: '/assets/clips/doze.webm',
    category: 'sleepy',
    loop: true,
    startPose: 'lay',
    endPose: 'lay',
    weight: 14,
    minDuration: 8,
    maxDuration: 30,
  },
  {
    id: 'sleep_loop',
    clip: '/assets/clips/sleep_loop.webm',
    category: 'sleepy',
    loop: true,
    startPose: 'curl',
    endPose: 'curl',
    weight: 18,
    minDuration: 20,
    maxDuration: 120,
  },
] as const

/** 启动时的初始动作 */
export const INITIAL_ACTION_ID = 'idle_sit_loop'

/** 按 id 查找 */
export function getActionById(id: string): Action | undefined {
  return ACTIONS.find(a => a.id === id)
}
