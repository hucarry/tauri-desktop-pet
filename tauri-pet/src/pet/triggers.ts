import type { Trigger } from './types'

/**
 * 触发器表：被外部事件激活，可强制切到某动作或某类别。
 *
 * 优先级约定（数值越高越优先）：
 *    100  系统强制（拖动、退出等，由 UI 层直接处理）
 *     80  用户高互动（点击）
 *     50  环境变化（鼠标靠近）
 *     20  长时间空闲
 *
 * 同一时刻只生效优先级最高的一个；触发器被消费后退出。
 */
export const TRIGGERS: readonly Trigger[] = [
  {
    event: 'click',
    priority: 80,
    forceAction: 'lick_paw',
    canInterruptSleep: true,
  },
  {
    event: 'mouse_near',
    priority: 50,
    forceAction: 'look_at_user',
    forceCategory: 'active',
    canInterruptSleep: false,
  },
  {
    event: 'idle_timeout',
    priority: 20,
    forceCategory: 'sleepy',
    canInterruptSleep: false,
  },
] as const
