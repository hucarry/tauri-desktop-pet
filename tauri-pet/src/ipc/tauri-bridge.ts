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
