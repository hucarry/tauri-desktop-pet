/**
 * 输入监听层：把 DOM 事件归一化成状态机能消费的语义事件。
 *
 * 当前覆盖：
 *   - 左键点击（onClick）
 *   - 右键退出（onRightClick，由调用方决定是退出窗口还是弹菜单）
 *   - 鼠标在猫"实体范围"附近（onProximity true/false）
 *
 * 后续可扩展：键盘、托盘、全局快捷键等。
 */

export interface InputCallbacks {
  onClick: () => void
  onRightClick: (e: MouseEvent) => void
  /** near=true 表示鼠标进入猫附近半径，false 表示离开 */
  onProximity: (near: boolean) => void
  /** 左键按下（用于触发窗口拖拽，不影响后续 click 事件） */
  onDragStart?: () => void
}

export interface InputOptions {
  /** 鼠标接近半径（像素）。鼠标距 stage 中心 < 此值 → near=true */
  proximityRadius?: number
  /** 节流间隔（ms） */
  proximityThrottleMs?: number
}

export function bindInput(
  stageEl: HTMLElement,
  cb: InputCallbacks,
  opts: InputOptions = {},
): () => void {
  const proximityRadius = opts.proximityRadius ?? 200
  const throttleMs = opts.proximityThrottleMs ?? 100

  const onClick = (e: MouseEvent) => {
    if (e.button === 0) cb.onClick()
  }

  const onMouseDown = (e: MouseEvent) => {
    // 仅左键，且当前不是穿透状态（mousedown 能到这里说明鼠标在猫身上）
    if (e.button !== 0) return
    cb.onDragStart?.()
  }

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault()
    cb.onRightClick(e)
  }

  let lastNear: boolean | null = null
  let lastFire = 0
  const onMove = (e: MouseEvent) => {
    const now = performance.now()
    if (now - lastFire < throttleMs) return
    lastFire = now

    const rect = stageEl.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const dx = e.clientX - cx
    const dy = e.clientY - cy
    const near = Math.hypot(dx, dy) < proximityRadius
    if (near !== lastNear) {
      lastNear = near
      cb.onProximity(near)
    }
  }

  const onLeave = () => {
    if (lastNear !== false) {
      lastNear = false
      cb.onProximity(false)
    }
  }

  stageEl.addEventListener('click', onClick)
  stageEl.addEventListener('mousedown', onMouseDown)
  stageEl.addEventListener('contextmenu', onContextMenu)
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mouseleave', onLeave)

  // 返回解绑函数
  return () => {
    stageEl.removeEventListener('click', onClick)
    stageEl.removeEventListener('mousedown', onMouseDown)
    stageEl.removeEventListener('contextmenu', onContextMenu)
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mouseleave', onLeave)
  }
}
