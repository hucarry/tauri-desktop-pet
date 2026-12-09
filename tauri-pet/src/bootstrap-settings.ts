import { emit, listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { ACTIONS } from '@pet/actions'
import type { Action, AnchorPose, Category } from '@pet/types'
import { deleteCustomClip, saveCustomClip, setSettingsTitlebarTheme } from '@ipc/tauri-bridge'
import { loadCustomClipMap, type CustomClipMap } from './custom-clips'
import { hasBuiltinClip } from './pet/clips'
import { $ } from './dom'
import { settings } from './settings'
import type { SettingsTheme } from './settings'
import './settings-ui.css'

const ACTION_NAMES: Record<string, string> = {
  idle_sit_loop: '静坐待机',
  idle_lay_loop: '趴卧待机',
  lick_paw: '舔爪',
  look_around: '四处张望',
  stand_idle: '站立待机',
  walk_step: '桌面漫步',
  look_at_user: '注视主人',
  yawn: '打哈欠',
  doze: '打盹',
  sleep_loop: '熟睡',
}

const CATEGORY_NAMES: Record<Category, string> = {
  active: '活跃',
  calm: '平静',
  sleepy: '困倦',
}

const POSE_NAMES: Record<AnchorPose, string> = {
  sit: '坐姿',
  lay: '趴卧',
  curl: '蜷卧',
  stand: '站姿',
}

function getActionName(action: Action): string {
  return ACTION_NAMES[action.id] ?? action.id
}

export async function bootstrapSettings(): Promise<void> {
  document.body.classList.add('settings-active')
  const stage = document.getElementById('app')
  if (stage) stage.hidden = true
  const settingsRoot = $<HTMLDivElement>('settings-root')
  settingsRoot.hidden = false

  bindTitlebar()
  bindTheme(settingsRoot)
  bindTabs(settingsRoot)
  await bindRuntimeSettings(settingsRoot)
  await bindActionLibrary()
}

function bindTitlebar(): void {
  const win = getCurrentWindow()
  const minimizeBtn = document.getElementById('tb-minimize')
  const maximizeBtn = document.getElementById('tb-maximize')
  const closeBtn = document.getElementById('tb-close')

  minimizeBtn?.addEventListener('click', () => {
    void win.minimize()
  })
  maximizeBtn?.addEventListener('click', () => {
    void win.toggleMaximize()
  })
  closeBtn?.addEventListener('click', () => {
    void win.close()
  })
}

function bindTheme(settingsRoot: HTMLElement): void {
  const buttons = settingsRoot.querySelectorAll<HTMLButtonElement>('[data-theme]')
  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
  let selectedTheme = settings.get('theme')

  const applyTheme = (theme: SettingsTheme, animate = false): void => {
    selectedTheme = theme
    const resolvedTheme = theme === 'system' ? (systemTheme.matches ? 'dark' : 'light') : theme
    document.documentElement.dataset.settingsTheme = resolvedTheme
    document.documentElement.style.colorScheme = resolvedTheme
    void setSettingsTitlebarTheme(resolvedTheme === 'dark')
    buttons.forEach(button => {
      const active = button.dataset.theme === theme
      button.classList.toggle('active', active)
      button.setAttribute('aria-pressed', String(active))
    })

    if (animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.documentElement.classList.add('theme-transition')
      window.setTimeout(() => document.documentElement.classList.remove('theme-transition'), 240)
    }
  }

  applyTheme(selectedTheme)
  buttons.forEach(button => {
    button.addEventListener('click', () => {
      const theme = button.dataset.theme as SettingsTheme
      settings.set('theme', theme)
      applyTheme(theme, true)
    })
  })

  systemTheme.addEventListener('change', () => {
    if (selectedTheme === 'system') applyTheme('system', true)
  })
}

function bindTabs(settingsRoot: HTMLElement): void {
  const navItems = settingsRoot.querySelectorAll<HTMLButtonElement>('.nav-item')
  const sections = settingsRoot.querySelectorAll<HTMLElement>('.tab-section')

  navItems.forEach(item => {
    item.addEventListener('click', () => {
      const tabName = item.dataset.tab
      if (item.classList.contains('active')) return
      navItems.forEach(n => n.classList.remove('active'))
      item.classList.add('active')

      sections.forEach(sec => {
        sec.hidden = sec.id !== `tab-${tabName}`
      })

      const activeSection = settingsRoot.querySelector<HTMLElement>(`#tab-${tabName}`)
      if (activeSection && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        activeSection.animate([{ opacity: 0.25 }, { opacity: 1 }], {
          duration: 150,
          easing: 'ease-out',
        })
      }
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
  const isBuiltin = hasBuiltinClip(action.clip)
  const isMissing = !isBuiltin && !isCustom
  const status = getClipStatus(isCustom, isMissing)
  const clipUrl = isCustom ? customClipMap[action.id] : isBuiltin ? action.clip : ''

  const card = document.createElement('div')
  card.className = 'action-card'
  card.dataset.category = action.category
  card.appendChild(createCardHeader(action, status.text, status.className))
  card.appendChild(createPreview(clipUrl))
  card.appendChild(createCardActions(action, isCustom, onChanged))
  return card
}

function getClipStatus(isCustom: boolean, isMissing: boolean): { text: string; className: string } {
  if (isCustom) return { text: '已替换', className: 'custom' }
  if (isMissing) return { text: '素材缺失', className: 'missing' }
  return { text: '内置素材', className: 'builtin' }
}

function createCardHeader(action: Action, statusText: string, statusClass: string): HTMLElement {
  const idSpan = document.createElement('span')
  idSpan.className = 'action-id'
  idSpan.textContent = getActionName(action)
  idSpan.title = `动作 ID：${action.id}`

  const categorySpan = document.createElement('span')
  categorySpan.className = 'action-category'
  categorySpan.textContent = `${CATEGORY_NAMES[action.category]} · ${POSE_NAMES[action.startPose]}起始`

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
  icon.textContent = 'WEBM'

  placeholder.append(icon, document.createTextNode('暂无素材，请上传 WebM'))
  previewDiv.appendChild(placeholder)
  return previewDiv
}

function createCardActions(action: Action, isCustom: boolean, onChanged: () => void): HTMLElement {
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
      if (!confirm(`确定要恢复“${getActionName(action)}”的默认素材吗？`)) return
      await deleteCustomClip(action.id)
      onChanged()
    })
    actionsDiv.appendChild(resetBtn)
  }

  return actionsDiv
}
