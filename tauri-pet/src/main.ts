import './style.css'
import { PetStateMachine, type DebugSnapshot } from '@pet/state-machine'
import { VideoPlayer } from '@render/video-player'
import { bindInput } from '@render/input'
import { HitTest } from '@render/hit-test'
import { bindContextMenu } from '@render/context-menu'
import {
  closePetWindow,
  startWindowDragging,
  openSettingsWindow,
  getCustomClips,
  saveCustomClip,
  deleteCustomClip
} from '@ipc/tauri-bridge'
import { WalkDriver } from '@render/walk'
import { convertFileSrc } from '@tauri-apps/api/core'
import { emit, listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { ACTIONS } from '@pet/actions'

/**
 * 入口：组装状态机、视频渲染、输入监听、命中测试、右键菜单。
 */

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id)
  if (!el) throw new Error(`element #${id} not found`)
  return el as T
}

let customClipMap: Record<string, string> = {}

async function loadCustomClips(): Promise<void> {
  try {
    const clips = await getCustomClips()
    customClipMap = {}
    for (const [id, absPath] of Object.entries(clips)) {
      customClipMap[id] = convertFileSrc(absPath)
    }
  } catch (err) {
    console.warn('[main] loadCustomClips failed:', err)
  }
}

async function bootstrap(): Promise<void> {
  const stage = $<HTMLDivElement>('app')
  const video = $<HTMLVideoElement>('pet-video')
  const debugOverlay = $<HTMLDivElement>('debug-overlay')
  const ctxmenuEl = $<HTMLDivElement>('ctxmenu')

  // 1. 视频播放器
  const player = new VideoPlayer(video, {
    onEnded: () => sm.onPlaybackEnded(),
  })

  // 1.2 加载自定义素材映射，并绑定至播放器覆盖解析钩子
  await loadCustomClips()
  VideoPlayer.getClipOverride = (id) => customClipMap[id]

  // 1.3 监听并热更新素材映射
  const unlistenUpdated = await listen('custom-clip-updated', async () => {
    await loadCustomClips()
  })

  // 1.4 加载初始运行参数并监听实时更新
  const savedPersonality = localStorage.getItem('deskpet_personality') || 'lazy'
  const savedAlwaysOnTop = localStorage.getItem('deskpet_always_on_top') !== 'false'
  const savedShowDebug = localStorage.getItem('deskpet_show_debug') === 'true'

  void getCurrentWindow().setAlwaysOnTop(savedAlwaysOnTop)
  debugOverlay.hidden = !savedShowDebug

  const unlistenPersonality = await listen('settings-personality-changed', (event) => {
    const personalityId = event.payload as string
    sm.setPersonality(personalityId)
  })

  const unlistenAlwaysOnTop = await listen('settings-always-on-top-changed', (event) => {
    const value = event.payload as boolean
    void getCurrentWindow().setAlwaysOnTop(value)
  })

  const unlistenShowDebug = await listen('settings-show-debug-changed', (event) => {
    const value = event.payload as boolean
    debugOverlay.hidden = !value
    sm.setDebugEnabled(value)
  })

  // 1.5 寻路漫步驱动
  const walkDriver = new WalkDriver()

  // 2. 状态机
  const sm = new PetStateMachine({
    onPlay: item => {
      player.play(item)
      walkDriver.onPlay(item)
    },
    onDebug: snap => renderDebug(debugOverlay, snap),
  }, {
    personalityId: savedPersonality,
    debugEnabled: savedShowDebug,
  })

  // 3. 右键菜单
  const ctxmenu = bindContextMenu(ctxmenuEl, {
    onPersonality: id => {
      sm.setPersonality(id)
      localStorage.setItem('deskpet_personality', id)
      void emit('settings-personality-changed', id)
    },
    onToggleDebug: () => {
      const targetState = !debugOverlay.hidden
      debugOverlay.hidden = targetState
      sm.setDebugEnabled(!targetState)
      localStorage.setItem('deskpet_show_debug', (!targetState).toString())
      void emit('settings-show-debug-changed', !targetState)
    },
    onSettings: () => {
      void openSettingsWindow()
    },
    onQuit: () => void closePetWindow(),
  })

  // 4. 命中测试 —— 透明区鼠标穿透（需要在 bindInput 之前创建，供拖拽回调使用）
  const hitTest = new HitTest(video)
  hitTest.start()

  // 5. 拖拽安全恢复：拖拽期间暂停 hit-test，结束后恢复
  let dragResumeTimer: number | undefined
  const onDragMouseUp = () => {
    // 拖拽结束，短暂延迟后恢复 hit-test（让窗口位置稳定）
    dragResumeTimer = window.setTimeout(() => hitTest.resume(), 150)
  }

  // 6. 输入绑定（点击 / 右键 / 鼠标接近 / 拖拽）
  bindInput(stage, {
    onClick: () => sm.onClick(),
    onRightClick: e => ctxmenu.show(e.clientX, e.clientY),
    onProximity: near => sm.onMouseProximity(near),
    onDragStart: () => {
      // 拖拽前暂停 hit-test，防止穿透切换打断拖拽
      hitTest.pause()
      if (dragResumeTimer !== undefined) {
        window.clearTimeout(dragResumeTimer)
        dragResumeTimer = undefined
      }
      // mouseup 时恢复（Tauri 拖拽结束后 webview 会收到 mouseup）
      window.addEventListener('mouseup', onDragMouseUp, { once: true })
      // 安全兜底：5 秒后无论如何恢复，防止 mouseup 丢失
      dragResumeTimer = window.setTimeout(() => hitTest.resume(), 5000)
      void startWindowDragging()
    },
  })

  // 7. 全局快捷键：Ctrl+Shift+D 切换调试 overlay
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
      e.preventDefault()
      const targetState = !debugOverlay.hidden
      debugOverlay.hidden = targetState
      sm.setDebugEnabled(!targetState)
      localStorage.setItem('deskpet_show_debug', (!targetState).toString())
      void emit('settings-show-debug-changed', !targetState)
    }
  }
  window.addEventListener('keydown', onKey)

  // 7.5 窗口可见性：托盘"隐藏/显示"时挂起/恢复视频解码，释放 GPU 内存。
  //     状态机继续在后台运行，恢复时无缝接上最新动作。
  const unlistenVisibility = await listen('pet-visibility', (event) => {
    const visible = event.payload as boolean
    if (visible) {
      player.resume()
      hitTest.resume()
    } else {
      player.suspend()
      hitTest.pause()
    }
  })

  // 8. 启动状态机
  sm.start()

  // 热重载时清理
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      sm.stop()
      hitTest.stop()
      ctxmenu.destroy()
      unlistenUpdated()
      unlistenPersonality()
      unlistenAlwaysOnTop()
      unlistenShowDebug()
      unlistenVisibility()
      walkDriver.onPlay({ kind: 'action', action: { id: 'stop' } as any })
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mouseup', onDragMouseUp)
      if (dragResumeTimer !== undefined) window.clearTimeout(dragResumeTimer)
    })
  }
}

async function bootstrapSettings(): Promise<void> {
  // 1. 设置样式与显示隐藏状态
  document.body.classList.add('settings-active')
  const stage = document.getElementById('app')
  if (stage) stage.hidden = true
  const settingsRoot = $<HTMLDivElement>('settings-root')
  settingsRoot.hidden = false

  // 2. 侧边栏导航 Tab 切换
  const navItems = settingsRoot.querySelectorAll<HTMLButtonElement>('.nav-item')
  const sections = settingsRoot.querySelectorAll<HTMLElement>('.tab-section')
  
  navItems.forEach(item => {
    item.addEventListener('click', () => {
      const tabName = item.dataset.tab
      navItems.forEach(n => n.classList.remove('active'))
      item.classList.add('active')
      
      sections.forEach(sec => {
        if (sec.id === `tab-${tabName}`) {
          sec.hidden = false
        } else {
          sec.hidden = true
        }
      })
    })
  })

  // 3. 基本运行设置初始化与事件绑定
  // 3.1 性格单选按钮
  const savedPersonality = localStorage.getItem('deskpet_personality') || 'lazy'
  const radio = settingsRoot.querySelector<HTMLInputElement>(`input[name="personality"][value="${savedPersonality}"]`)
  if (radio) radio.checked = true

  const radioInputs = settingsRoot.querySelectorAll<HTMLInputElement>('input[name="personality"]')
  radioInputs.forEach(input => {
    input.addEventListener('change', () => {
      if (input.checked) {
        const val = input.value
        localStorage.setItem('deskpet_personality', val)
        void emit('settings-personality-changed', val)
      }
    })
  })

  // 监听主窗口可能改变的性格（比如右键菜单），进行联动同步
  const unlistenPersonality = await listen('settings-personality-changed', (event) => {
    const val = event.payload as string
    const rad = settingsRoot.querySelector<HTMLInputElement>(`input[name="personality"][value="${val}"]`)
    if (rad) rad.checked = true
  })

  // 3.2 窗口始终置顶复选框
  const chkAlwaysOnTop = $<HTMLInputElement>('chk-always-on-top')
  const savedAlwaysOnTop = localStorage.getItem('deskpet_always_on_top') !== 'false'
  chkAlwaysOnTop.checked = savedAlwaysOnTop

  chkAlwaysOnTop.addEventListener('change', () => {
    const val = chkAlwaysOnTop.checked
    localStorage.setItem('deskpet_always_on_top', val ? 'true' : 'false')
    void emit('settings-always-on-top-changed', val)
  })

  // 监听联动置顶更改
  const unlistenAlwaysOnTop = await listen('settings-always-on-top-changed', (event) => {
    chkAlwaysOnTop.checked = event.payload as boolean
  })

  // 3.3 显示状态调试面板复选框
  const chkShowDebug = $<HTMLInputElement>('chk-show-debug')
  const savedShowDebug = localStorage.getItem('deskpet_show_debug') === 'true'
  chkShowDebug.checked = savedShowDebug

  chkShowDebug.addEventListener('change', () => {
    const val = chkShowDebug.checked
    localStorage.setItem('deskpet_show_debug', val ? 'true' : 'false')
    void emit('settings-show-debug-changed', val)
  })

  // 监听来自主窗口快捷键 (Ctrl+Shift+D) 触发的调试面板状态同步
  const unlistenShowDebug = await listen('settings-show-debug-changed', (event) => {
    chkShowDebug.checked = event.payload as boolean
  })

  // 4. 动作素材库渲染逻辑
  const actionsGrid = $<HTMLDivElement>('actions-grid')

  const refreshGrid = async () => {
    await loadCustomClips()
    actionsGrid.innerHTML = ''

    for (const action of ACTIONS) {
      const isCustom = !!customClipMap[action.id]
      const isBuiltin = action.weight > 0 && !isCustom
      const isMissing = action.weight === 0 && !isCustom

      let statusText = '内置素材'
      let statusClass = 'builtin'
      if (isCustom) {
        statusText = '已替换'
        statusClass = 'custom'
      } else if (isMissing) {
        statusText = '素材缺失'
        statusClass = 'missing'
      }

      const card = document.createElement('div')
      card.className = 'action-card'

      const clipUrl = isCustom ? customClipMap[action.id] : (isBuiltin ? action.clip : '')

      const headerDiv = document.createElement('div')
      headerDiv.className = 'card-header'
      headerDiv.innerHTML = `
        <div class="action-info">
          <span class="action-id">${action.id}</span>
          <span class="action-category">分类: ${action.category} | 起始姿态: ${action.startPose}</span>
        </div>
        <span class="status-badge ${statusClass}">${statusText}</span>
      `
      card.appendChild(headerDiv)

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
      } else {
        previewDiv.innerHTML = `
          <div class="preview-placeholder">
            <span>📷</span>
            暂无素材，请上传 WebM
          </div>
        `
      }
      card.appendChild(previewDiv)

      const actionsDiv = document.createElement('div')
      actionsDiv.className = 'card-actions'

      const uploadLabel = document.createElement('label')
      uploadLabel.className = 'btn-upload-label'
      uploadLabel.textContent = isCustom ? '替换 WebM' : '上传 WebM'
      
      const fileInput = document.createElement('input')
      fileInput.type = 'file'
      fileInput.accept = 'video/webm'
      fileInput.className = 'btn-upload-input'
      fileInput.addEventListener('change', async (e) => {
        const target = e.target as HTMLInputElement
        const file = target.files?.[0]
        if (!file) return

        try {
          uploadLabel.textContent = '保存中...'
          const buffer = await file.arrayBuffer()
          const bytes = new Uint8Array(buffer)
          await saveCustomClip(action.id, bytes)
        } catch (err: any) {
          console.error('[settings] upload failed:', err)
          alert('上传保存失败：' + (err?.message || err))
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
          if (confirm(`确定要恢复 ${action.id} 的默认素材吗？`)) {
            await deleteCustomClip(action.id)
          }
        })
        actionsDiv.appendChild(resetBtn)
      }

      card.appendChild(actionsDiv)
      actionsGrid.appendChild(card)
    }
  }

  const unlistenClips = await listen('custom-clip-updated', () => {
    refreshGrid().catch(e => console.error(e))
  })

  await refreshGrid()

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      unlistenPersonality()
      unlistenAlwaysOnTop()
      unlistenShowDebug()
      unlistenClips()
    })
  }
}

function renderDebug(el: HTMLElement, s: DebugSnapshot): void {
  const d = s.drive
  const w = s.modeWeights
  const cur =
    s.current.kind === 'action'
      ? `action: ${s.current.action.id} [${s.current.action.category}]`
      : `bridge: ${s.current.bridge.id} → ${s.current.thenAction.id}`

  el.textContent =
    `${cur}\n` +
    `personality: ${s.personalityId}\n` +
    `energy: ${d.energy.toFixed(0)}  curiosity: ${d.curiosity.toFixed(0)}  mood: ${d.mood.toFixed(0)}\n` +
    `mode w  active: ${w.active.toFixed(2)}  calm: ${w.calm.toFixed(2)}  sleepy: ${w.sleepy.toFixed(2)}\n` +
    `pending triggers: ${s.pendingTriggers}`
}

function checkRoute(): void {
  const urlParams = new URLSearchParams(window.location.search)
  if (urlParams.get('page') === 'settings') {
    bootstrapSettings().catch(err => {
      console.error('[main] failed to bootstrap settings page:', err)
    })
  } else {
    bootstrap().catch(err => {
      console.error('[main] failed to bootstrap main app:', err)
    })
  }
}

checkRoute()
