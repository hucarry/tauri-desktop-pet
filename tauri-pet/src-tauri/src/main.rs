// 防止 Windows release 构建时弹出额外的控制台窗口
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::collections::HashMap;
use tauri::menu::{Menu, MenuItemBuilder};
use tauri::tray::{TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, WebviewWindow};

const MAX_CLIP_SIZE: usize = 50 * 1024 * 1024;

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

/// 让 Windows 原生标题栏跟随设置页面的暖色明暗主题。
#[tauri::command]
fn set_settings_titlebar_theme(window: WebviewWindow, dark: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::ffi::c_void;
        use windows::Win32::Graphics::Dwm::{
            DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR,
        };

        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        // COLORREF 的字节顺序是 0x00BBGGRR。
        let (caption, text, border): (u32, u32, u32) = if dark {
            (0x001f2429, 0x00e7eef6, 0x00424c59)
        } else {
            (0x00f0f5f8, 0x00383d49, 0x00d4dde6)
        };

        for (attribute, color) in [
            (DWMWA_CAPTION_COLOR, caption),
            (DWMWA_TEXT_COLOR, text),
            (DWMWA_BORDER_COLOR, border),
        ] {
            unsafe {
                DwmSetWindowAttribute(
                    hwnd,
                    attribute,
                    &color as *const u32 as *const c_void,
                    std::mem::size_of::<u32>() as u32,
                )
                .map_err(|e| e.to_string())?;
            }
        }
    }

    Ok(())
}

/// 鼠标在窗口客户区中的位置（CSS 像素），以及窗口客户区尺寸。
/// 即便窗口正在 ignore_cursor_events 状态，也能拿到全局光标坐标。
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CursorInWindow {
    primary_down: bool,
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

    #[cfg(windows)]
    let primary_down = {
        use windows::Win32::UI::Input::KeyboardAndMouse::{
            GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON,
        };
        use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_SWAPBUTTON};
        unsafe {
            let button = if GetSystemMetrics(SM_SWAPBUTTON) == 0 {
                VK_LBUTTON
            } else {
                VK_RBUTTON
            };
            GetAsyncKeyState(button.0 as i32) < 0
        }
    };
    #[cfg(not(windows))]
    let primary_down = false;
    Ok(CursorInWindow {
        x,
        y,
        w,
        h,
        primary_down,
    })
}

/// 打开设置窗口。如果已打开，则显示并聚焦之；否则，创建一个新窗口。
#[tauri::command]
async fn open_settings_window(app_handle: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app_handle.get_webview_window("settings") {
        let _ = window.show();
        let _ = window.set_focus();
    } else {
        let config = app_handle
            .config()
            .app
            .windows
            .iter()
            .find(|config| config.label == "settings")
            .ok_or_else(|| "找不到设置窗口配置".to_string())?;
        let _window = tauri::WebviewWindowBuilder::from_config(&app_handle, config)
            .map_err(|e| e.to_string())?
            .build()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// 保存自定义视频素材。
/// bytes 是二进制文件流（即 JavaScript 中的 ArrayBuffer 转换而来的 Uint8Array）。
#[tauri::command]
fn save_custom_clip(
    app_handle: tauri::AppHandle,
    id: String,
    bytes: Vec<u8>,
) -> Result<String, String> {
    validate_clip_id(&id)?;
    if bytes.len() > MAX_CLIP_SIZE {
        return Err(format!(
            "文件太大：{:.1} MB，上限 {} MB",
            bytes.len() as f64 / 1024.0 / 1024.0,
            MAX_CLIP_SIZE / 1024 / 1024,
        ));
    }

    let app_data = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let custom_clips_dir = app_data.join("custom_clips");
    std::fs::create_dir_all(&custom_clips_dir).map_err(|e| e.to_string())?;

    let file_path = custom_clips_dir.join(format!("{}.webm", id));
    std::fs::write(&file_path, bytes).map_err(|e| e.to_string())?;

    // 通知所有窗口素材有更新
    let _ = app_handle.emit("custom-clip-updated", &id);

    Ok(file_path.to_string_lossy().to_string())
}

/// 删除自定义视频素材。
#[tauri::command]
fn delete_custom_clip(app_handle: tauri::AppHandle, id: String) -> Result<(), String> {
    validate_clip_id(&id)?;

    let app_data = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let file_path = app_data.join("custom_clips").join(format!("{}.webm", id));
    if file_path.exists() {
        std::fs::remove_file(file_path).map_err(|e| e.to_string())?;
    }

    // 通知所有窗口素材有更新
    let _ = app_handle.emit("custom-clip-updated", &id);

    Ok(())
}

/// 获取当前所有已保存的自定义素材的本地绝对路径。
#[tauri::command]
fn get_custom_clips(app_handle: tauri::AppHandle) -> Result<HashMap<String, String>, String> {
    let mut map = HashMap::new();
    let app_data = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let custom_clips_dir = app_data.join("custom_clips");
    if !custom_clips_dir.exists() {
        return Ok(map);
    }

    if let Ok(entries) = std::fs::read_dir(custom_clips_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(ext) = path.extension() {
                    if ext == "webm" {
                        if let Some(stem) = path.file_stem() {
                            let action_id = stem.to_string_lossy().to_string();
                            let abs_path = path.to_string_lossy().to_string();
                            map.insert(action_id, abs_path);
                        }
                    }
                }
            }
        }
    }
    Ok(map)
}

fn validate_clip_id(id: &str) -> Result<(), String> {
    if id.is_empty() {
        return Err("动作 ID 不能为空".into());
    }
    if id.len() > 64 {
        return Err("动作 ID 过长（上限 64 字符）".into());
    }
    if !id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(format!(
            "动作 ID 包含非法字符：'{}'（仅允许字母、数字、下划线、连字符）",
            id,
        ));
    }
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            close_pet_window,
            set_cursor_passthrough,
            set_settings_titlebar_theme,
            get_cursor_in_window,
            open_settings_window,
            save_custom_clip,
            delete_custom_clip,
            get_custom_clips,
        ])
        .setup(|app| {
            // 初始化阶段的钩子。
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_always_on_top(true);
            }

            // 创建系统托盘菜单
            let quit_i = MenuItemBuilder::new("退出").id("quit").build(app)?;
            let show_i = MenuItemBuilder::new("显示").id("show").build(app)?;
            let hide_i = MenuItemBuilder::new("隐藏").id("hide").build(app)?;
            let settings_i = MenuItemBuilder::new("设置").id("settings").build(app)?;
            let menu = Menu::with_items(app, &[&show_i, &hide_i, &settings_i, &quit_i])?;

            let _tray = TrayIconBuilder::new()
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => {
                        app.exit(0);
                    }
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                            // 通知前端恢复视频解码
                            let _ = app.emit("pet-visibility", true);
                        }
                    }
                    "hide" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.hide();
                            // 通知前端挂起视频解码，释放 GPU 内存
                            let _ = app.emit("pet-visibility", false);
                        }
                    }
                    "settings" => {
                        tauri::async_runtime::spawn(open_settings_window(app.clone()));
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::DoubleClick { .. } = event {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                            // 通知前端恢复视频解码
                            let _ = app.emit("pet-visibility", true);
                        }
                    }
                })
                .icon(app.default_window_icon().unwrap().clone())
                .build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::{validate_clip_id, MAX_CLIP_SIZE};

    #[test]
    fn clip_id_accepts_valid_identifiers() {
        assert!(validate_clip_id("idle_sit_loop").is_ok());
        assert!(validate_clip_id("walk-step-1").is_ok());
        assert!(validate_clip_id(&"a".repeat(64)).is_ok());
    }

    #[test]
    fn clip_id_rejects_empty_and_too_long() {
        assert!(validate_clip_id("").is_err());
        assert!(validate_clip_id(&"a".repeat(65)).is_err());
    }

    #[test]
    fn clip_id_rejects_path_traversal_and_special_chars() {
        for bad in ["../evil", "a/b", "a\\b", "clip.webm", "has space", "中文"] {
            assert!(validate_clip_id(bad).is_err(), "expected err for {bad}");
        }
    }

    #[test]
    fn max_clip_size_is_50_mib() {
        assert_eq!(MAX_CLIP_SIZE, 50 * 1024 * 1024);
    }
}
