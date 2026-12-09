export interface InputCallbacks {
  onClick: () => void
  onRightClick: (event: MouseEvent) => void
  onDragStart: () => void
}

export function bindInput(stage: HTMLElement, cb: InputCallbacks): () => void {
  let press: { id: number; x: number; y: number } | undefined

  const onDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest('#ctxmenu'))
      return
    stage.setPointerCapture(event.pointerId)
    press = { id: event.pointerId, x: event.screenX, y: event.screenY }
  }

  const onMove = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.id) return
    if (Math.hypot(event.screenX - press.x, event.screenY - press.y) < 4) return
    press = undefined
    stage.releasePointerCapture(event.pointerId)
    if (event.buttons & 1) cb.onDragStart()
  }

  const onUp = (event: PointerEvent) => {
    if (press?.id !== event.pointerId || event.button !== 0) return
    press = undefined
    cb.onClick()
  }

  const onCancel = (event: PointerEvent) => {
    if (press?.id === event.pointerId) press = undefined
  }
  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault()
    cb.onRightClick(event)
  }

  stage.addEventListener('pointerdown', onDown)
  stage.addEventListener('pointermove', onMove)
  stage.addEventListener('pointerup', onUp)
  stage.addEventListener('pointercancel', onCancel)
  stage.addEventListener('lostpointercapture', onCancel)
  stage.addEventListener('contextmenu', onContextMenu)
  return () => {
    stage.removeEventListener('pointerdown', onDown)
    stage.removeEventListener('pointermove', onMove)
    stage.removeEventListener('pointerup', onUp)
    stage.removeEventListener('pointercancel', onCancel)
    stage.removeEventListener('lostpointercapture', onCancel)
    stage.removeEventListener('contextmenu', onContextMenu)
  }
}
