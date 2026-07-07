import { emit, listen } from '@tauri-apps/api/event'
import { ACTIONS } from '@pet/actions'
import type { Action } from '@pet/types'
import { deleteCustomClip, saveCustomClip } from '@ipc/tauri-bridge'
import { loadCustomClipMap, type CustomClipMap } from './custom-clips'
import { $ } from './dom'
import { settings } from './settings'

export async function bootstrapSettings(): Promise<void> {
  document.body.classList.add('settings-active')
  const stage = document.getElementById('app')
  if (stage) stage.hidden = true
  const settingsRoot = $<HTMLDivElement>('settings-root')
  settingsRoot.hidden = false

  bindTabs(settingsRoot)
  await bindRuntimeSettings(settingsRoot)
  await bindActionLibrary()
}

function bindTabs(settingsRoot: HTMLElement): void {
  const navItems = settingsRoot.querySelectorAll<HTMLButtonElement>('.nav-item')
  const sections = settingsRoot.querySelectorAll<HTMLElement>('.tab-section')

  navItems.forEach(item => {
    item.addEventListener('click', () => {
      const tabName = item.dataset.tab
      navItems.forEach(n => n.classList.remove('active'))
      item.classList.add('active')

      sections.forEach(sec => {
        sec.hidden = sec.id !== `tab-${tabName}`
      })
    })
  })
}

async function bindRuntimeSettings(settingsRoot: HTMLElement): Promise<void> {
  const savedPersonality = settings.get('personality')
  const radio = settingsRoot.querySelector<HTMLInputElement>(
    `input[name="personality"][value="${savedPersonality}"]`,
  )
  if (radio) radio.checked = true

  settingsRoot.querySelectorAll<HTMLInputElement>('input[name="personality"]').forEach(input => {
    input.addEventListener('change', () => {
      if (!input.checked) return
      settings.set('personality', input.value)
      void emit('settings-personality-changed', input.value)
    })
  })

  const unlistenPersonality = await listen('settings-personality-changed', event => {
    const val = event.payload as string
    const rad = settingsRoot.querySelector<HTMLInputElement>(
      `input[name="personality"][value="${val}"]`,
    )
    if (rad) rad.checked = true
  })

  const chkAlwaysOnTop = $<HTMLInputElement>('chk-always-on-top')
  chkAlwaysOnTop.checked = settings.get('alwaysOnTop')
  chkAlwaysOnTop.addEventListener('change', () => {
    const val = chkAlwaysOnTop.checked
    settings.set('alwaysOnTop', val)
    void emit('settings-always-on-top-changed', val)
  })

  const unlistenAlwaysOnTop = await listen('settings-always-on-top-changed', event => {
    chkAlwaysOnTop.checked = event.payload as boolean
  })

  const chkShowDebug = $<HTMLInputElement>('chk-show-debug')
  chkShowDebug.checked = settings.get('showDebug')
  chkShowDebug.addEventListener('change', () => {
    const val = chkShowDebug.checked
    settings.set('showDebug', val)
    void emit('settings-show-debug-changed', val)
  })

  const unlistenShowDebug = await listen('settings-show-debug-changed', event => {
    chkShowDebug.checked = event.payload as boolean
  })

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      unlistenPersonality()
      unlistenAlwaysOnTop()
      unlistenShowDebug()
    })
  }
}

async function bindActionLibrary(): Promise<void> {
  const actionsGrid = $<HTMLDivElement>('actions-grid')
  let customClipMap: CustomClipMap = {}

  const refreshGrid = async () => {
    customClipMap = await loadCustomClipMap()
    actionsGrid.replaceChildren()

    for (const action of ACTIONS) {
      actionsGrid.appendChild(
        createActionCard(action, customClipMap, () => {
          refreshGrid().catch(e => console.error(e))
        }),
      )
    }
  }

  const unlistenClips = await listen('custom-clip-updated', () => {
    refreshGrid().catch(e => console.error(e))
  })

  await refreshGrid()

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      unlistenClips()
    })
  }
}

function createActionCard(
  action: Action,
  customClipMap: CustomClipMap,
  onChanged: () => void,
): HTMLElement {
  const isCustom = !!customClipMap[action.id]
  const isBuiltin = action.weight > 0 && !isCustom
  const isMissing = action.weight === 0 && !isCustom
  const status = getClipStatus(isCustom, isMissing)
  const clipUrl = isCustom ? customClipMap[action.id] : isBuiltin ? action.clip : ''

  const card = document.createElement('div')
  card.className = 'action-card'
  card.appendChild(createCardHeader(action, status.text, status.className))
  card.appendChild(createPreview(clipUrl))
  card.appendChild(createCardActions(action, isCustom, onChanged))
  return card
}

function getClipStatus(
  isCustom: boolean,
  isMissing: boolean,
): { text: string; className: string } {
  if (isCustom) return { text: '已替换', className: 'custom' }
  if (isMissing) return { text: '素材缺失', className: 'missing' }
  return { text: '内置素材', className: 'builtin' }
}

function createCardHeader(action: Action, statusText: string, statusClass: string): HTMLElement {
  const idSpan = document.createElement('span')
  idSpan.className = 'action-id'
  idSpan.textContent = action.id

  const categorySpan = document.createElement('span')
  categorySpan.className = 'action-category'
  categorySpan.textContent = `分类: ${action.category} | 起始姿态: ${action.startPose}`

  const infoDiv = document.createElement('div')
  infoDiv.className = 'action-info'
  infoDiv.append(idSpan, categorySpan)

  const badge = document.createElement('span')
  badge.className = `status-badge ${statusClass}`
  badge.textContent = statusText

  const headerDiv = document.createElement('div')
  headerDiv.className = 'card-header'
  headerDiv.append(infoDiv, badge)
  return headerDiv
}

function createPreview(clipUrl: string | undefined): HTMLElement {
  const previewDiv = document.createElement('div')
  previewDiv.className = 'preview-container'

  if (clipUrl) {
    const video = document.createElement('video')
    video.className = 'preview-video'
    video.src = clipUrl
    video.autoplay = true
    video.muted = true
    video.loop = true
    video.playsInline = true
    previewDiv.appendChild(video)
    return previewDiv
  }

  const placeholder = document.createElement('div')
  placeholder.className = 'preview-placeholder'

  const icon = document.createElement('span')
  icon.textContent = '📷'

  placeholder.append(icon, document.createTextNode('暂无素材，请上传 WebM'))
  previewDiv.appendChild(placeholder)
  return previewDiv
}

function createCardActions(
  action: Action,
  isCustom: boolean,
  onChanged: () => void,
): HTMLElement {
  const actionsDiv = document.createElement('div')
  actionsDiv.className = 'card-actions'

  const uploadLabel = document.createElement('label')
  uploadLabel.className = 'btn-upload-label'
  uploadLabel.textContent = isCustom ? '替换 WebM' : '上传 WebM'

  const fileInput = document.createElement('input')
  fileInput.type = 'file'
  fileInput.accept = 'video/webm'
  fileInput.className = 'btn-upload-input'
  fileInput.addEventListener('change', async e => {
    const target = e.target as HTMLInputElement
    const file = target.files?.[0]
    if (!file) return

    try {
      uploadLabel.textContent = '保存中...'
      const bytes = new Uint8Array(await file.arrayBuffer())
      await saveCustomClip(action.id, bytes)
      onChanged()
    } catch (err) {
      console.error('[settings] upload failed:', err)
      alert(`上传保存失败：${err instanceof Error ? err.message : String(err)}`)
      uploadLabel.textContent = isCustom ? '替换 WebM' : '上传 WebM'
    }
  })

  uploadLabel.appendChild(fileInput)
  actionsDiv.appendChild(uploadLabel)

  if (isCustom) {
    const resetBtn = document.createElement('button')
    resetBtn.className = 'btn-reset'
    resetBtn.textContent = '恢复默认'
    resetBtn.addEventListener('click', async () => {
      if (!confirm(`确定要恢复 ${action.id} 的默认素材吗？`)) return
      await deleteCustomClip(action.id)
      onChanged()
    })
    actionsDiv.appendChild(resetBtn)
  }

  return actionsDiv
}
