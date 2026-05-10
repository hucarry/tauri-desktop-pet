// 防止 Windows release 构建时弹出额外的控制台窗口
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use tauri::{Manager, WebviewWindow};

/// 关闭桌宠主窗口（前端右键菜单调用）。
#[tauri::command]
fn close_pet_window(window: WebviewWindow) -> Result<(), String> {
    window.close().map_err(|e| e.to_string())
}

/// 设置鼠标穿透。
/// `enable=true`：透明区域不接收鼠标事件，点击会穿透到桌面下层窗口。
/// `enable=false`：恢复正常接收事件，可以点猫、拖动。
#[tauri::command]
fn set_cursor_passthrough(window: WebviewWindow, enable: bool) -> Result<(), String> {
    window
        .set_ignore_cursor_events(enable)
        .map_err(|e| e.to_string())
}

/// 鼠标在窗口客户区中的位置（CSS 像素），以及窗口客户区尺寸。
/// 即便窗口正在 ignore_cursor_events 状态，也能拿到全局光标坐标。
#[derive(Serialize)]
struct CursorInWindow {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

#[tauri::command]
fn get_cursor_in_window(window: WebviewWindow) -> Result<CursorInWindow, String> {
    let global = window.cursor_position().map_err(|e| e.to_string())?;
    let win_pos = window.outer_position().map_err(|e| e.to_string())?;
    let inner = window.inner_size().map_err(|e| e.to_string())?;
    let scale = window.scale_factor().map_err(|e| e.to_string())?;

    let x = (global.x - win_pos.x as f64) / scale;
    let y = (global.y - win_pos.y as f64) / scale;
    let w = inner.width as f64 / scale;
    let h = inner.height as f64 / scale;

    Ok(CursorInWindow { x, y, w, h })
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            close_pet_window,
            set_cursor_passthrough,
            get_cursor_in_window,
        ])
        .setup(|app| {
            // 初始化阶段的钩子。后续放：托盘、全局快捷键、配置加载等。
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_always_on_top(true);
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
