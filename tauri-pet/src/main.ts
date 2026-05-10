import './style.css'
import { PetStateMachine, type DebugSnapshot } from '@pet/state-machine'
import { VideoPlayer } from '@render/video-player'
import { bindInput } from '@render/input'
import { HitTest } from '@render/hit-test'
import { bindContextMenu } from '@render/context-menu'
import { closePetWindow, startWindowDragging } from '@ipc/tauri-bridge'

/**
 * 入口：组装状态机、视频渲染、输入监听、命中测试、右键菜单。
 */

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id)
  if (!el) throw new Error(`element #${id} not found`)
  return el as T
}

function bootstrap(): void {
  const stage = $<HTMLDivElement>('app')
  const video = $<HTMLVideoElement>('pet-video')
  const debugOverlay = $<HTMLDivElement>('debug-overlay')
  const ctxmenuEl = $<HTMLDivElement>('ctxmenu')

  // 1. 视频播放器
  const player = new VideoPlayer(video, {
    onEnded: () => sm.onPlaybackEnded(),
  })

  // 2. 状态机
  const sm = new PetStateMachine({
    onPlay: item => player.play(item),
    onDebug: snap => renderDebug(debugOverlay, snap),
  })

  // 3. 右键菜单
  const ctxmenu = bindContextMenu(ctxmenuEl, {
    onPersonality: id => sm.setPersonality(id),
    onToggleDebug: () => {
      debugOverlay.hidden = !debugOverlay.hidden
    },
    onQuit: () => void closePetWindow(),
  })

  // 4. 输入绑定（点击 / 右键 / 鼠标接近）
  bindInput(stage, {
    onClick: () => sm.onClick(),
    onRightClick: e => ctxmenu.show(e.clientX, e.clientY),
    onProximity: near => sm.onMouseProximity(near),
    onDragStart: () => void startWindowDragging(),
  })

  // 5. 命中测试 —— 透明区鼠标穿透
  const hitTest = new HitTest(video)
  hitTest.start()

  // 6. 全局快捷键：Ctrl+Shift+D 切换调试 overlay
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
      e.preventDefault()
      debugOverlay.hidden = !debugOverlay.hidden
    }
  }
  window.addEventListener('keydown', onKey)

  // 7. 启动状态机
  sm.start()

  // 热重载时清理
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      sm.stop()
      hitTest.stop()
      ctxmenu.destroy()
      window.removeEventListener('keydown', onKey)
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

bootstrap()
