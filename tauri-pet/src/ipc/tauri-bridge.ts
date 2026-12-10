import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'

/**
 * 与 Rust 后端通信的薄封装。
 *
 * 设计原则：
 *   - 这里的每个函数对应 Rust 端的一个 #[tauri::command]
 *   - 业务逻辑不放这里，只做参数包装和错误兜底
 *   - 状态机和渲染层通过这层调用 Rust，不直接 invoke
 */

export interface CursorInWindow {
  x: number
  y: number
  primaryDown: boolean
  w: number
  h: number
}

/** 获取鼠标在桌宠窗口客户区中的位置（CSS 像素）与窗口尺寸 */
export async function getCursorInWindow(): Promise<CursorInWindow> {
  return invoke<CursorInWindow>('get_cursor_in_window')
}

/** 关闭桌宠主窗口（右键菜单调用） */
export async function closePetWindow(): Promise<void> {
  try {
    await invoke('close_pet_window')
  } catch (err) {
    console.warn('[ipc] close_pet_window failed:', err)
  }
}

/**
 * 切换鼠标穿透。
 * 透明区域应该 enable=true，让点击穿到桌面；
 * 猫"实体"上 enable=false，正常接收点击/拖拽。
 */
export async function setCursorPassthrough(enable: boolean): Promise<void> {
  try {
    await invoke('set_cursor_passthrough', { enable })
  } catch (err) {
    console.warn('[ipc] set_cursor_passthrough failed:', err)
  }
}

/** 同步 Windows 原生标题栏与设置页面主题。其他平台会安全忽略。 */
export async function setSettingsTitlebarTheme(dark: boolean): Promise<void> {
  try {
    await invoke('set_settings_titlebar_theme', { dark })
  } catch (err) {
    console.warn('[ipc] set_settings_titlebar_theme failed:', err)
  }
}

/**
 * 启动窗口拖拽。
 * 在 mousedown 时调用，Tauri 会接管鼠标事件直到 mouseup。
 * 仅鼠标移动了才算拖动；纯点击行为 click 事件依旧会触发。
 */
export async function startWindowDragging(): Promise<void> {
  try {
    await getCurrentWindow().startDragging()
  } catch (err) {
    console.warn('[ipc] startDragging failed:', err)
  }
}

/** 打开设置/素材库窗口 */
export async function openSettingsWindow(): Promise<void> {
  try {
    await invoke('open_settings_window')
  } catch (err) {
    console.warn('[ipc] open_settings_window failed:', err)
  }
}

/** 保存自定义视频素材（传输 Uint8Array 二进制流） */
export async function saveCustomClip(id: string, bytes: Uint8Array): Promise<string> {
  try {
    return await invoke<string>('save_custom_clip', { id, bytes })
  } catch (err) {
    console.warn('[ipc] save_custom_clip failed:', err)
    throw err
  }
}

/** 删除自定义视频素材 */
export async function deleteCustomClip(id: string): Promise<void> {
  try {
    await invoke('delete_custom_clip', { id })
  } catch (err) {
    console.warn('[ipc] delete_custom_clip failed:', err)
  }
}

/** 获取当前所有已保存的自定义素材的绝对路径映射 */
export async function getCustomClips(): Promise<Record<string, string>> {
  try {
    return await invoke<Record<string, string>>('get_custom_clips')
  } catch (err) {
    console.warn('[ipc] get_custom_clips failed:', err)
    return {}
  }
}
