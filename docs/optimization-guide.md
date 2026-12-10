# DeskPet 迭代与优化指南

> 记录当前工程的**待办事项与演进路线**；已完成的历史审计项已归档在文末。

---

## 目录

- [当前待办（Active）](#当前待办active)
  - [A-1 补齐视频素材](#a-1-补齐视频素材)
  - [A-2 Rust 端模块拆分](#a-2-rust-端模块拆分)
- [长期规划（P4）](#长期规划p4)
  - [P4-1 Bridge 多跳寻路](#p4-1-bridge-多跳寻路)
  - [P4-2 跨平台适配](#p4-2-跨平台适配)
  - [P4-3 自动更新机制](#p4-3-自动更新机制)
  - [P4-4 性能监控 / 日志上报](#p4-4-性能监控--日志上报)
  - [P4-5 国际化](#p4-5-国际化)
- [已完成项归档](#已完成项归档)

---

## 当前待办（Active）

### A-1 补齐视频素材

**现状：** `src/pet/actions.ts` 定义了 10 个动作，`src/pet/bridges.ts` 定义了 6 个过渡。目前 `public/assets/clips/` 已内置 `idle_sit_loop.webm`、`lick_paw.webm`、`look_at_user.webm` 共 3 个动作，`public/assets/bridges/` 为空。

**阶段一（最小可玩集）：**

| 优先级 | 素材 | 类型 | 说明 |
| :---: | :--- | :--- | :--- |
| ★★★ | `yawn.webm` | `sleepy` 动作 | 让 `sleepy` 类别有默认动作可选 |
| ★★★ | `look_around.webm` | `calm` 动作 | 丰富 `calm` 行为 |
| ★★☆ | `stand_idle.webm` | `active` 动作 | `active` 类别更多选择 |
| ★★☆ | `sit_to_lay.webm` / `lay_to_sit.webm` | `bridge` 过渡 | 连接 `sit` 与 `lay` 姿态 |

**阶段二（完整体验集）：** 补齐 `idle_lay_loop`、`walk_step`、`doze`、`sleep_loop` 及剩余 4 个过渡。

**制作流程：**

```powershell
# 方式 1：启动 Chroma Studio 可视化抠像并按 176px 猫头宽度校准（推荐）
cd tauri-pet
npm run studio

# 方式 2：使用 CLI 编码脚本（统一 960×720 画布）
.\tools\encode.ps1 -InputPath '猫打哈欠.mov' -Name yawn -Normalize -SourceHeadWidth 182
```

---

### A-2 Rust 端模块拆分

**现状：** `src-tauri/src/main.rs` 目前约 340 行（含单测）。随着跨平台适配、日志与更多系统能力加入，建议按职责拆分：

```text
src-tauri/src/
├── main.rs          # Tauri Builder 与 setup
├── commands.rs      # #[tauri::command] 命令
├── tray.rs          # 系统托盘构建与事件处理
└── clip_manager.rs  # 自定义素材读写与校验
```

---

## 长期规划（P4）

### P4-1 Bridge 多跳寻路

`findBridge()` 目前仅支持单跳查找。若 `sit → curl` 无直连过渡，但存在 `sit → lay → curl` 路径，可在 `src/pet/bridges.ts` 中实现 BFS 最短路径查找，并在 `state-machine.ts` 中支持连续播放过渡队列。

### P4-2 跨平台适配

- **macOS**：补充 `.icns` 图标，验证 `set_ignore_cursor_events` 与全局鼠标按键状态获取（替代 `GetAsyncKeyState`），适配 `set_settings_titlebar_theme`。
- **Linux**：补充 `.png` 图标，验证 Wayland / X11 下透明窗口与鼠标穿透行为。

### P4-3 自动更新机制

接入 Tauri 官方 `@tauri-apps/plugin-updater`，在 `tauri.conf.json` 配置 GitHub Releases 更新源，实现无感版本升级。

### P4-4 性能监控 / 日志上报

当前错误仅输出到 `console.warn`。后续可接入 `tauri-plugin-log` 将前端未捕获异常与 Rust 后端日志持久化到应用数据目录，方便用户反馈问题时附带日志。

### P4-5 国际化

抽取设置界面与右键菜单中的中文文案至 `i18n/zh-CN.json` / `en-US.json`，支持多语言切换。

---

## 已完成项归档

<details>
<summary>✅ 查看已完成的历史优化项（P0–P3）</summary>

| 原编号 | 优化项 | 落地方式 |
| :--- | :--- | :--- |
| P0-1 | 修复 `devUrl` 硬编码 IP | `tauri.conf.json` 已改为 `http://localhost:30140` |
| P0-3 | 添加单元测试 | 已接入 Vitest，`src/pet/__tests__/` 共 22 个用例 |
| P1-1 | 拆分 `main.ts` | 已拆分为 `main.ts`、`bootstrap-pet.ts`、`bootstrap-settings.ts` |
| P1-2 | 统一设置持久化层 | 已抽离类型安全的 `src/settings.ts` |
| P1-3 | 消除 `VideoPlayer` 静态字段 | 已改为回调注入与 `resolveClip` 解析 |
| P1-4 | 消除设置页面 `innerHTML` XSS 隐患 | `bootstrap-settings.ts` 已全部改用 DOM API + `textContent` |
| P2-1 | 接入 ESLint + Prettier | 已配置 ESLint 9 flat config + Prettier 并在 CI 强制校验 |
| P2-2 | 添加 GitHub Actions CI | 已创建 `.github/workflows/ci.yml` |
| P2-3 | 接入 Commitlint | 已配置 `commitlint.config.js` + Husky `commit-msg` |
| P2-4 | 添加 Changelog 自动生成 | 已接入 `conventional-changelog-cli`（`npm run changelog`） |
| P3-1 | 文件上传大小限制 | `save_custom_clip` 已增加 `MAX_CLIP_SIZE`（50 MiB）校验 |
| P3-2 | ID 路径注入校验 | 已增加 `validate_clip_id` 白名单校验 |
| A-2/A-3/A-5 | 测试扩展、IPC 收口、多屏漫步、Release 工作流 | 已补充 `render/` 与 Rust 单测、收口 `getCursorInWindow`、接入 `currentMonitor()` 与 `release.yml` |

</details>
