<div align="center">

# DeskPet

**基于透明 WebM 视频与三层情绪状态机的写实桌面宠物**

你的猫咪会根据「体力 / 好奇心 / 心情」自主决策行为，而不是机械地随机切换动画。

[![Version](https://img.shields.io/badge/version-0.1.0-111827?style=flat-square)](https://github.com/hucarry/tauri-desktop-pet)
[![Tauri](https://img.shields.io/badge/Tauri-2.x-24C8D8?style=flat-square&logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-2021-EA580C?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.x-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)

[核心特性](#-核心特性) · [架构设计](#-架构设计) · [快速开始](#-快速开始) · [素材制作](#-素材制作) · [交互指南](#-交互指南) · [开发规范](#-开发规范)

</div>

---

## ✨ 核心特性

| 能力 | 说明 |
| :--- | :--- |
| **写实视频驱动** | 使用带 Alpha 透明通道的真实猫咪 WebM（VP9 + `yuva420p`）视频素材 |
| **三层情绪状态机** | `Drive`（体力 / 好奇 / 心情）→ `Mode`（活跃 / 平静 / 困倦）→ `Action`（动作池） |
| **性格偏置系统** | 内置「懒猫 / 好奇 / 高冷」预设，通过 `modeBias` 与 `actionBias` 影响决策权重 |
| **像素级透明穿透** | 离屏 Canvas 逐帧采样 Alpha，透明区域鼠标穿透桌面，猫体区域可点击与拖拽 |
| **姿态平滑过渡** | 跨姿势切换自动插入 `Bridge` 过渡片段，避免动作跳变 |
| **桌面漫步** | 播放 `walk_step` 时驱动窗口水平移动，触及屏幕边缘自动调头 |
| **低功耗与托盘** | 自适应检测频率与节流 IPC；托盘隐藏时自动清空视频解码缓冲释放 GPU 内存 |
| **素材热替换** | 独立设置窗口支持上传自定义 WebM 实时替换任意动作，不覆盖内置资源 |

---

## 🏗️ 架构设计

项目严格遵循 **逻辑与渲染分离** 的分层约束：`pet/` 纯逻辑无 DOM 依赖，`render/` 只执行渲染与输入采集，`ipc/` 仅作 Rust 命令薄封装。

```mermaid
flowchart LR
    subgraph Frontend["Tauri WebView 前端"]
        direction LR
        P["pet/<br/>三层状态机（纯逻辑）"] --> R["render/<br/>VideoPlayer · HitTest · WalkDriver"]
        R --> I["ipc/<br/>tauri-bridge.ts"]
    end
    I <-->|Tauri IPC / Events| B["src-tauri/<br/>窗口管理 · 全局光标 · 系统托盘 · 文件 I/O"]
```

### 状态机决策流

```mermaid
flowchart TD
    D["Drive 隐藏参数<br/>energy / curiosity / mood（每秒 tick）"] --> M["Mode 权重<br/>active / calm / sleepy"]
    M --> A["Action 动作池<br/>叠加 Personality 性格偏置加权抽样"]
    A --> B{"startPose == endPose ?"}
    B -- "是" --> V["VideoPlayer 播放"]
    B -- "否" --> BR["插入 Bridge 过渡片段"] --> V
    V --> HW["HitTest 穿透采样 & WalkDriver 漫步"]
```

<details>
<summary>📁 查看完整目录结构</summary>

```text
DeskPet/
├── .github/workflows/ci.yml        # GitHub Actions CI（检查 + 测试）
├── docs/
│   └── git-conventions.md          # Conventional Commits 提交规范
└── tauri-pet/                      # 主工程目录
    ├── index.html                  # 双窗口共用入口 HTML
    ├── package.json                # 依赖与脚本
    ├── public/assets/
    │   ├── clips/                  # 内置动作素材 (.webm)
    │   └── bridges/                # 内置过渡素材 (.webm)
    ├── src/
    │   ├── main.ts                 # 路由分发（桌宠窗 / 设置窗）
    │   ├── bootstrap-pet.ts        # 桌宠主窗口装配
    │   ├── bootstrap-settings.ts   # 设置窗口与素材库逻辑
    │   ├── custom-clips.ts         # 自定义素材路径转换
    │   ├── settings.ts             # 本地偏好持久化
    │   ├── pet/                    # 状态机层（纯逻辑 + Vitest 单测）
    │   │   ├── state-machine.ts    # 核心状态机
    │   │   ├── drive.ts            # Drive 更新与 Mode 映射
    │   │   ├── actions.ts          # 动作表
    │   │   ├── bridges.ts          # 过渡表
    │   │   ├── personalities.ts    # 性格预设
    │   │   ├── triggers.ts         # 事件触发器
    │   │   ├── clips.ts            # 内置素材索引
    │   │   ├── types.ts            # 共享类型定义
    │   │   └── __tests__/          # 状态机单元测试
    │   ├── render/                 # 渲染与交互层
    │   │   ├── video-player.ts     # 视频播放与挂起/恢复
    │   │   ├── hit-test.ts         # 自适应 Alpha 穿透检测
    │   │   ├── walk.ts             # 桌面漫步驱动器
    │   │   ├── input.ts            # 点击/拖拽手势归一化
    │   │   └── context-menu.ts     # 右键菜单
    │   └── ipc/
    │       └── tauri-bridge.ts     # Rust IPC 薄封装
    ├── src-tauri/                  # Rust 后端
    │   ├── Cargo.toml
    │   ├── tauri.conf.json         # 双窗口 / CSP / 打包配置
    │   ├── capabilities/           # 最小权限声明
    │   └── src/main.rs             # IPC 命令、托盘与 Win32 API
    └── tools/
        ├── encode.ps1              # FFmpeg CLI 编码脚本
        └── chroma-studio/          # 本地 Web 抠像与头宽校准工具
```

</details>

---

## 🚀 快速开始

### 环境要求

- **Node.js** `18+`
- **Rust** `1.70+`
- **Windows**：Visual Studio Build Tools（C++ 桌面开发）与 WebView2（Win10/11 通常已预装）
- **FFmpeg** `5.0+`（可选，仅制作视频素材时需要）

### 运行与构建

```bash
# 1. 克隆仓库
git clone https://github.com/hucarry/tauri-desktop-pet.git
cd tauri-desktop-pet/tauri-pet

# 2. 安装前端依赖
npm install

# 3. 启动开发模式（Vite + Tauri 窗口热重载）
npm run tauri:dev

# 4. 构建生产安装包
npm run tauri:build
```

### 常用脚本

| 命令 | 说明 |
| :--- | :--- |
| `npm run tauri:dev` | 启动桌面端开发模式 |
| `npm run tauri:build` | 构建 Release 安装包（输出至 `src-tauri/target/release`） |
| `npm run studio` | 启动 **Chroma Studio** 本地视频抠像与校准工具（`http://127.0.0.1:30170`） |
| `npm test` | 运行 Vitest 单元测试 |
| `npm run typecheck` | TypeScript 严格类型检查 |
| `npm run lint` | ESLint 代码检查 |
| `npm run format:check` | Prettier 格式校验 |

---

## 🎬 素材制作

### 视频规范

- **编码格式**：WebM（VP9 + `yuva420p` 透明通道，`-auto-alt-ref 0`）
- **机位与锚点**：统一使用 `960×720` 画布与底部中心锚点，保持同一视角与距离
- **姿势闭环**：每段视频需满足 `startPose` → `endPose`；`loop: true` 片段需头尾同姿

### Chroma Studio 与编码脚本

推荐使用内置可视化工具 **Chroma Studio**，或直接运行 `tools/encode.ps1`：

```powershell
# 启动图形化抠像与头宽校准工具
npm run studio

# CLI 归一化编码（统一主体缩放至 960×720 画布）
.\tools\encode.ps1 -InputPath '源文件.mov' -Name idle_sit_loop -Normalize

# 按猫头宽度校准（不同镜头/品种差异大时推荐，导出统一头宽至 176px）
.\tools\encode.ps1 -InputPath '源文件.mov' -Name look_around -Normalize -SourceHeadWidth 182
```

> [!TIP]
> 运行桌宠后，右键点击猫咪 → **桌宠设置**，即可在「素材库」面板直接上传自定义 `.webm` 替换任意动作，实时热生效且不会覆盖内置文件。

### 内置素材进度

| 类型 | 已内置 | 待补齐 |
| :--- | :--- | :--- |
| **动作 (`clips`)** | `idle_sit_loop` · `lick_paw` · `look_at_user` | `idle_lay_loop` · `look_around` · `stand_idle` · `walk_step` · `yawn` · `doze` · `sleep_loop` |
| **过渡 (`bridges`)** | — | `sit_to_lay` · `lay_to_sit` · `lay_to_curl` · `curl_to_lay` · `sit_to_stand` · `stand_to_sit` |

---

## 🎮 交互指南

| 操作 | 行为反馈 |
| :--- | :--- |
| **左键点击** | 触发高优先级互动（默认 `lick_paw`），完成后回到坐姿待机 |
| **左键拖拽** | 自由移动桌宠窗口位置 |
| **右键点击** | 打开菜单（切换性格 / 调试面板 / 打开设置 / 退出） |
| **鼠标靠近** | 触发 `mouse_near`，猫咪抬头注视主人（`look_at_user`） |
| **长时间静置** | 超过 5 分钟触发 `idle_timeout`，有困倦素材时进入打盹/睡眠 |
| **`Ctrl + Shift + D`** | 显示 / 隐藏左上角状态机调试浮层 |
| **托盘双击** | 唤醒并聚焦桌宠窗口 |

<details>
<summary>⚙️ 扩展开发：新增动作、性格与窗口配置</summary>

**1. 新增动作**（编辑 `tauri-pet/src/pet/actions.ts`）

```typescript
{
  id: 'stretch',
  clip: '/assets/clips/stretch.webm',
  category: 'active',
  loop: false,
  startPose: 'sit',
  endPose: 'sit',
  weight: 15,
}
```

**2. 新增性格**（编辑 `tauri-pet/src/pet/personalities.ts`）

```typescript
{
  id: 'playful',
  name: '顽皮',
  modeBias: { active: 2.0, calm: 0.5, sleepy: 0.3 },
  actionBias: { walk_step: 2.5, stretch: 2.0 },
}
```

**3. 窗口配置**（`tauri-pet/src-tauri/tauri.conf.json`）

主窗口默认尺寸为 `213×160`（匹配 `960×720` 的 `4:3` 比例），启用无边框透明置顶（`decorations: false`、`transparent: true`、`alwaysOnTop: true`、`skipTaskbar: true`）。

</details>

---

## 🛠️ 开发规范

- **提交规范**：遵循 Conventional Commits（由 Husky + commitlint 强制校验），格式为 `<type>(<scope>): <中文描述>`，详见 [docs/git-conventions.md](docs/git-conventions.md)。
- **架构约束**：`pet/` 保持纯函数与纯 TS 逻辑以便独立单测；新增 IPC 命令统一封装在 `src/ipc/tauri-bridge.ts`。

### 路线图

- [x] 三层情绪状态机 + 透明 WebM 视频播放引擎
- [x] 自适应 Alpha 透明穿透 + 拖拽 + 右键菜单
- [x] 系统托盘 + 隐藏挂起释放 GPU 内存
- [x] 独立设置面板 + 自定义素材热替换 + Chroma Studio
- [x] 桌面漫步驱动器 + 状态机单元测试 + GitHub Actions CI
- [ ] 补齐全部内置动作与 Bridge 过渡素材
- [ ] 跨平台支持（macOS / Linux 光标与标题栏适配）
- [ ] 应用自动更新与更多性格动作扩展
