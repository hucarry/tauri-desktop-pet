import type { AnchorPose, Bridge } from './types'

/**
 * 过渡片段表（Bridges）。
 *
 * 当 A.endPose !== B.startPose 时，状态机会查这个表插入一段过渡。
 * 例如 idle_sit_loop (endPose=sit) → doze (startPose=lay)
 *      → 插入 sit_to_lay 过渡片段
 *
 * 当前为占位骨架：clip 字段都指向不存在的素材。
 */
export const BRIDGES: readonly Bridge[] = [
  {
    id: 'sit_to_lay',
    clip: '/assets/bridges/sit_to_lay.webm',
    startPose: 'sit',
    endPose: 'lay',
  },
  {
    id: 'lay_to_sit',
    clip: '/assets/bridges/lay_to_sit.webm',
    startPose: 'lay',
    endPose: 'sit',
  },
  {
    id: 'lay_to_curl',
    clip: '/assets/bridges/lay_to_curl.webm',
    startPose: 'lay',
    endPose: 'curl',
  },
  {
    id: 'curl_to_lay',
    clip: '/assets/bridges/curl_to_lay.webm',
    startPose: 'curl',
    endPose: 'lay',
  },
  {
    id: 'sit_to_stand',
    clip: '/assets/bridges/sit_to_stand.webm',
    startPose: 'sit',
    endPose: 'stand',
  },
  {
    id: 'stand_to_sit',
    clip: '/assets/bridges/stand_to_sit.webm',
    startPose: 'stand',
    endPose: 'sit',
  },
] as const

/**
 * 在 bridges 表中查找直接连接 from → to 的过渡。
 *
 * 当前实现只做一跳查找。若没有直接 bridge，可后续扩展为
 * BFS 找最短跳数路径（例如 sit → stand 没有，但 sit → lay → ... 可能通）。
 */
export function findBridge(
  from: AnchorPose,
  to: AnchorPose,
): Bridge | undefined {
  if (from === to) return undefined
  return BRIDGES.find(b => b.startPose === from && b.endPose === to)
}
