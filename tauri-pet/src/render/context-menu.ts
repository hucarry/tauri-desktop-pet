/**
 * 右键菜单：显示/隐藏 + 按钮事件分发。
 *
 * 菜单 DOM 已在 index.html 写好，按钮通过 data-act / data-val 标识动作。
 */

export interface ContextMenuCallbacks {
  onPersonality: (id: string) => void
  onToggleDebug: () => void
  onSettings: () => void
  onQuit: () => void
}

export function bindContextMenu(
  menuEl: HTMLElement,
  cb: ContextMenuCallbacks,
): {
  show: (clientX: number, clientY: number) => void
  hide: () => void
  destroy: () => void
} {
  const show = (clientX: number, clientY: number) => {
    menuEl.hidden = false
    // 先放出去测尺寸再纠正越界
    const rect = menuEl.getBoundingClientRect()
    const maxX = window.innerWidth - rect.width - 4
    const maxY = window.innerHeight - rect.height - 4
    menuEl.style.left = Math.max(4, Math.min(clientX, maxX)) + 'px'
    menuEl.style.top = Math.max(4, Math.min(clientY, maxY)) + 'px'
  }

  const hide = () => {
    menuEl.hidden = true
  }

  const onClick = (e: MouseEvent) => {
    const t = e.target as HTMLElement | null
    if (!t) return
    const btn = t.closest<HTMLButtonElement>('button[data-act]')
    if (!btn) return

    const act = btn.dataset.act
    const val = btn.dataset.val
    switch (act) {
      case 'personality':
        if (val) cb.onPersonality(val)
        break
      case 'toggle-debug':
        cb.onToggleDebug()
        break
      case 'settings':
        cb.onSettings()
        break
      case 'quit':
        cb.onQuit()
        break
    }
    hide()
  }

  // 点空白处关闭
  const onWindowMouseDown = (e: MouseEvent) => {
    if (menuEl.hidden) return
    if (!menuEl.contains(e.target as Node)) hide()
  }

  // Esc 关闭
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') hide()
  }

  menuEl.addEventListener('click', onClick)
  window.addEventListener('mousedown', onWindowMouseDown)
  window.addEventListener('keydown', onKeyDown)

  return {
    show,
    hide,
    destroy() {
      menuEl.removeEventListener('click', onClick)
      window.removeEventListener('mousedown', onWindowMouseDown)
      window.removeEventListener('keydown', onKeyDown)
    },
  }
}
