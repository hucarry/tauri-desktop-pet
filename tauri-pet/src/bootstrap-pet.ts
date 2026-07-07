import { emit, listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { $ } from './dom'
import { loadCustomClipMap, type CustomClipMap } from './custom-clips'
import { settings } from './settings'
import { closePetWindow, openSettingsWindow, startWindowDragging } from '@ipc/tauri-bridge'
import { PetStateMachine, type DebugSnapshot } from '@pet/state-machine'
import { bindContextMenu } from '@render/context-menu'
import { HitTest } from '@render/hit-test'
import { bindInput } from '@render/input'
import { VideoPlayer } from '@render/video-player'
import { WalkDriver } from '@render/walk'
import type { Action } from '@pet/types'

export async function bootstrapPet(): Promise<void> {
  const stage = $<HTMLDivElement>('app')
  const video = $<HTMLVideoElement>('pet-video')
  const debugOverlay = $<HTMLDivElement>('debug-overlay')
  const ctxmenuEl = $<HTMLDivElement>('ctxmenu')
  let customClipMap: CustomClipMap = {}

  const loadCustomClips = async () => {
    try {
      customClipMap = await loadCustomClipMap()
    } catch (err) {
      console.warn('[pet] loadCustomClips failed:', err)
    }
  }

  const player = new VideoPlayer(video, {
    onEnded: () => sm.onPlaybackEnded(),
    getClipOverride: id => customClipMap[id],
  })

  await loadCustomClips()

  const unlistenUpdated = await listen('custom-clip-updated', async () => {
    await loadCustomClips()
  })

  const savedPersonality = settings.get('personality')
  const savedAlwaysOnTop = settings.get('alwaysOnTop')
  const savedShowDebug = settings.get('showDebug')

  void getCurrentWindow().setAlwaysOnTop(savedAlwaysOnTop)
  debugOverlay.hidden = !savedShowDebug

  const unlistenPersonality = await listen('settings-personality-changed', event => {
    sm.setPersonality(event.payload as string)
  })

  const unlistenAlwaysOnTop = await listen('settings-always-on-top-changed', event => {
    void getCurrentWindow().setAlwaysOnTop(event.payload as boolean)
  })

  const unlistenShowDebug = await listen('settings-show-debug-changed', event => {
    const value = event.payload as boolean
    debugOverlay.hidden = !value
    sm.setDebugEnabled(value)
  })

  const walkDriver = new WalkDriver()
  const sm = new PetStateMachine(
    {
      onPlay: item => {
        player.play(item)
        walkDriver.onPlay(item)
      },
      onDebug: snap => renderDebug(debugOverlay, snap),
    },
    {
      personalityId: savedPersonality,
      debugEnabled: savedShowDebug,
    },
  )

  const ctxmenu = bindContextMenu(ctxmenuEl, {
    onPersonality: id => {
      sm.setPersonality(id)
      settings.set('personality', id)
      void emit('settings-personality-changed', id)
    },
    onToggleDebug: () => {
      const nextValue = debugOverlay.hidden
      debugOverlay.hidden = !nextValue
      sm.setDebugEnabled(nextValue)
      settings.set('showDebug', nextValue)
      void emit('settings-show-debug-changed', nextValue)
    },
    onSettings: () => {
      void openSettingsWindow()
    },
    onQuit: () => void closePetWindow(),
  })

  const hitTest = new HitTest(video)
  hitTest.start()

  let dragResumeTimer: number | undefined
  const onDragMouseUp = () => {
    dragResumeTimer = window.setTimeout(() => hitTest.resume(), 150)
  }

  bindInput(stage, {
    onClick: () => sm.onClick(),
    onRightClick: e => ctxmenu.show(e.clientX, e.clientY),
    onProximity: near => sm.onMouseProximity(near),
    onDragStart: () => {
      hitTest.pause()
      if (dragResumeTimer !== undefined) {
        window.clearTimeout(dragResumeTimer)
        dragResumeTimer = undefined
      }
      window.addEventListener('mouseup', onDragMouseUp, { once: true })
      dragResumeTimer = window.setTimeout(() => hitTest.resume(), 5000)
      void startWindowDragging()
    },
  })

  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
      e.preventDefault()
      const nextValue = debugOverlay.hidden
      debugOverlay.hidden = !nextValue
      sm.setDebugEnabled(nextValue)
      settings.set('showDebug', nextValue)
      void emit('settings-show-debug-changed', nextValue)
    }
  }
  window.addEventListener('keydown', onKey)

  const unlistenVisibility = await listen('pet-visibility', event => {
    const visible = event.payload as boolean
    if (visible) {
      player.resume()
      hitTest.resume()
    } else {
      player.suspend()
      hitTest.pause()
    }
  })

  sm.start()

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
      walkDriver.onPlay({ kind: 'action', action: { id: 'stop' } as Action })
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mouseup', onDragMouseUp)
      if (dragResumeTimer !== undefined) window.clearTimeout(dragResumeTimer)
    })
  }
}

function renderDebug(el: HTMLElement, s: DebugSnapshot): void {
  const d = s.drive
  const w = s.modeWeights
  const cur =
    s.current.kind === 'action'
      ? `action: ${s.current.action.id} [${s.current.action.category}]`
      : `bridge: ${s.current.bridge.id} -> ${s.current.thenAction.id}`

  el.textContent =
    `${cur}\n` +
    `personality: ${s.personalityId}\n` +
    `energy: ${d.energy.toFixed(0)}  curiosity: ${d.curiosity.toFixed(0)}  mood: ${d.mood.toFixed(0)}\n` +
    `mode w  active: ${w.active.toFixed(2)}  calm: ${w.calm.toFixed(2)}  sleepy: ${w.sleepy.toFixed(2)}\n` +
    `pending triggers: ${s.pendingTriggers}`
}
