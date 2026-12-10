# 🐈 DeskPet — 写实视频桌面宠物

> 基于透明 WebM 视频 + 三层情绪状态机 + Rust 后端的桌面宠物应用。  
> 你的猫咪会根据"体力 / 好奇心 / 心情"自主决策行为，不是随机切动画。

![version](https://img.shields.io/badge/version-0.1.0-blue)
![tauri](https://img.shields.io/badge/Tauri-2.x-24C8D8)
![rust](https://img.shields.io/badge/Rust-2021-orange)
![typescript](https://img.shields.io/badge/TypeScript-strict-3178C6)
![vite](https://img.shields.io/badge/Vite-6.x-646CFF)

---

## 📸 效果预览

*（截图/GIF 待补充：桌宠在桌面上坐着、舔爪子、漫步的效果）*

---

## ✨ 核心特色

| 特性 | 说明 |
|------|------|
| **写实视频驱动** | 用真实猫咪拍摄的透明通道 WebM 视频作为素材，非卡通绘制 |
| **三层情绪状态机** | Drive（体力/好奇/心情）→ Mode（活跃/平静/困倦）→ Action（具体动作），行为有"理由"而非纯随机 |
| **性格系统** | 懒猫 / 好奇 / 高冷三种性格预设，通过权重偏置乘子影响行为概率 |
| **透明穿透** | 逐像素 alpha 采样命中测试，透明区域鼠标穿透到桌面，猫身上可点击/拖拽 |
| **姿态过渡** | 不同姿势间自动插入 Bridge 过渡片段，避免视觉跳变 |
| **窗口漫步** | 上传专用 walk_step 素材后，猫咪可水平行走，碰边反弹 |
| **系统托盘** | 显示/隐藏/设置/退出，隐藏时自动释放 GPU 内存 |
| **素材热替换** | 设置面板可上传自定义 WebM 替换任意动作素材，实时生效 |
| **高性能** | 自适应检测频率、节流 IPC、按需 debug 计时器，常驻内存 < 50MB |

---

## 🏗️ 架构总览

```
┌─────────────────────────────────────────────────────┐
│                    Tauri 窗口                        │
│                                                     │
│  ┌─────────┐   ┌──────────┐   ┌──────────────────┐  │
│  │  pet/   │──▶│ render/  │──▶│     ipc/         │  │
│  │状态机层 │   │ 渲染层    │   │ Tauri IPC 封装   │  │
│  └─────────┘   └──────────┘   └──────────────────┘  │
│                                        │             │
└────────────────────────────────────────┼─────────────┘
                                         │
                                         ▼
                              ┌──────────────────┐
                              │   Rust 后端       │
                              │ 窗口管理/文件I/O  │
                              │ 系统托盘/光标API  │
                              └──────────────────┘
```

### 状态机决策流

```
Drive 隐藏参数 (energy / curiosity / mood)
    │  每秒 tick，受时间/互动/昼夜影响
    ▼
Mode 权重 (active / calm / sleepy)
    │  energy 高→active，低→sleepy，中间→calm
    ▼
Action 动作池 (按 category 分组 + 权重抽样)
    │  性格 Personality 的 modeBias / actionBias 叠加
    ▼
Bridge 过渡 (startPose ≠ endPose 时自动插入)
    │
    ▼
VideoPlayer 播放 → HitTest 穿透检测 → WalkDriver 行走
```

---

## 📁 项目结构

```
DeskPet/
├── docs/
│   └── git-conventions.md      # Git 提交规范（Conventional Commits）
├── tauri-pet/                   # 主项目目录
│   ├── index.html               # 入口 HTML（桌宠 + 设置页共用）
│   ├── package.json             # Node.js 依赖与脚本
│   ├── vite.config.ts           # Vite 配置（路径别名、HMR 端口）
│   ├── tsconfig.json            # TypeScript 严格配置
│   ├── public/
│   │   └── assets/
│   │       ├── clips/           # 动作视频素材 (.webm)
│   │       └── bridges/         # 过渡视频素材 (.webm)
│   ├── src/
│   │   ├── main.ts              # 入口：组装各模块 + 设置页面逻辑
│   │   ├── style.css            # 全局样式（桌宠窗口 + 设置面板）
│   │   ├── pet/                 # 🧠 状态机层（纯逻辑，无 DOM 依赖）
│   │   │   ├── types.ts         #   所有类型定义
│   │   │   ├── state-machine.ts #   核心状态机
│   │   │   ├── actions.ts       #   动作数据表
│   │   │   ├── bridges.ts       #   姿态过渡表
│   │   │   ├── drive.ts         #   Drive 参数更新 + Mode 权重映射
│   │   │   ├── personalities.ts #   性格预设
│   │   │   └── triggers.ts      #   触发器定义
│   │   ├── render/              # 🎬 渲染层（DOM / 视频 / 输入）
│   │   │   ├── video-player.ts  #   视频播放器（含挂起/恢复）
│   │   │   ├── hit-test.ts      #   透明区域穿透检测
│   │   │   ├── input.ts         #   输入事件归一化
│   │   │   ├── walk.ts          #   窗口漫步驱动器
│   │   │   └── context-menu.ts  #   右键菜单
│   │   └── ipc/                 # 📡 通信层（Tauri IPC 封装）
│   │       └── tauri-bridge.ts  #   Rust 命令薄封装
│   ├── src-tauri/               # 🦀 Rust 后端
│   │   ├── Cargo.toml           #   Rust 依赖 + release 优化
│   │   ├── tauri.conf.json      #   Tauri 窗口/安全/打包配置
│   │   ├── capabilities/        #   最小权限声明
│   │   └── src/
│   │       └── main.rs          #   IPC 命令 + 托盘 + 窗口管理
│   └── tools/
│       └── encode.ps1           # FFmpeg 视频编码脚本
└── .gitignore                   # 分类清晰的忽略规则
```

---

## 🚀 快速启动

### 环境要求

| 工具 | 最低版本 | 用途 |
|------|---------|------|
| [Node.js](https://nodejs.org/) | 18+ | 前端构建 |
| [Rust](https://rustup.rs/) | 1.70+ | Tauri 后端编译 |
| [Tauri CLI](https://v2.tauri.app/) | 2.x | 已包含在 devDependencies |
| [FFmpeg](https://ffmpeg.org/)（可选） | 5.0+ | 视频素材编码 |

> **Windows 额外要求：** 需要安装 [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)（含 C++ 桌面开发工作负载）和 [WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)（Windows 10/11 通常已预装）。

### 安装与运行

```bash
# 1. 克隆仓库
git clone https://github.com/你的用户名/DeskPet.git
cd DeskPet/tauri-pet

# 2. 安装前端依赖
npm install

# 3. 开发模式启动（同时启动 Vite dev server + Tauri 窗口）
npm run tauri:dev

# 4. 构建发布版本
npm run tauri:build
```

### 常用命令

| 命令 | 说明 |
|------|------|
| `npm run tauri:dev` | 启动开发模式（热重载） |
| `npm run tauri:build` | 构建生产版本（输出到 `src-tauri/target/release`） |
| `npm run dev` | 仅启动 Vite dev server（不启动 Tauri 窗口） |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm run build` | 仅构建前端（typecheck + vite build） |

---

## 🎬 视频素材制作

### 素材规范

| 项目 | 要求 |
|------|------|
| **格式** | WebM（VP9 编码 + yuva420p 像素格式） |
| **透明通道** | 必须包含 alpha 通道（背景完全透明） |
| **姿势约束** | 每段视频开始时猫处于 `startPose`，结束时回到 `endPose` |
| **循环动作** | `loop=true` 的片段必须头尾同姿，确保循环无跳变 |
| **机位一致** | 所有姿势统一使用同一机位（视角/距离/高度），避免切换穿帮 |

### 使用编码脚本

项目提供了 `tools/encode.ps1` 脚本，支持三种模式：

```powershell
# 基础编码：将 .mov 源文件编码为 .webm
.\tools\encode.ps1 -InputPath '源文件.mov' -Name idle_sit_loop

# 自动裁剪：检测 alpha 边界框并裁剪
.\tools\encode.ps1 -InputPath '源文件.mov' -Name idle_sit_loop -AutoCrop

# 归一化：统一猫咪大小到固定画布（推荐）
.\tools\encode.ps1 -InputPath '源文件.mov' -Name idle_sit_loop -Normalize

# 按参考猫头宽度校准（每段分别测量后统一缩放）
.\tools\encode.ps1 -InputPath '源文件.mov' -Name look_around -Normalize -SourceHeadWidth 182
```

Chroma Studio 默认按整段视频的透明主体高度中位数缩放，并使用相同的 960×720 画布和底部中心锚点。不同品种、镜头角度和姿势差异较大时，预览每段视频并标记该段猫头宽度，导出会将头宽统一到 176 像素。绿幕抠像或 alpha 透明必须先完整保留猫的毛发、耳朵和尾巴。

> 编码完成后，脚本会自动建议 Tauri 窗口尺寸。将输出的 `.webm` 放到 `public/assets/clips/`（动作）或 `public/assets/bridges/`（过渡），文件名与动作或过渡定义一致时，构建会自动识别素材。随机权重只控制抽样概率。

### 当前素材状态

| 类型 | 已有 | 缺失 |
|------|------|------|
| **动作 (clips)** | `idle_sit_loop`, `lick_paw`, `look_at_user` | `idle_lay_loop`, `look_around`, `stand_idle`, `walk_step`, `yawn`, `doze`, `sleep_loop` |
| **过渡 (bridges)** | 无 | `sit_to_lay`, `lay_to_sit`, `lay_to_curl`, `curl_to_lay`, `sit_to_stand`, `stand_to_sit` |

### 通过设置面板上传

运行桌宠后，右键点击猫咪 → "桌宠设置 · 素材库"，即可在图形界面中为每个动作上传自定义 WebM 文件。上传的素材保存在系统应用数据目录，不会覆盖内置文件。

---

## ⚙️ 配置参考

### 窗口配置（tauri.conf.json）

```jsonc
// src-tauri/tauri.conf.json → app.windows[0]
{
  "width": 213,       // 窗口宽度（CSS 像素），应匹配素材比例
  "height": 160,      // 窗口高度
  "decorations": false, // 无标题栏
  "transparent": true,  // 窗口透明
  "alwaysOnTop": true,  // 默认置顶
  "skipTaskbar": true   // 不出现在任务栏
}
```

### 新增动作

在 `src/pet/actions.ts` 的 `ACTIONS` 数组中添加：

```typescript
{
  id: 'stretch',                           // 唯一标识
  clip: '/assets/clips/stretch.webm',      // 素材路径
  category: 'active',                       // 所属情绪类别
  loop: false,                              // 是否循环
  startPose: 'sit',                         // 起始姿势
  endPose: 'sit',                           // 结束姿势
  weight: 15,                               // 被选中的权重（0 = 不参与抽样）
},
```

### 新增性格

在 `src/pet/personalities.ts` 的 `PERSONALITIES` 数组中添加：

```typescript
{
  id: 'playful',
  name: '顽皮',
  modeBias: { active: 2.0, calm: 0.5, sleepy: 0.3 },
  actionBias: {
    walk_step: 2.5,
    stretch: 2.0,
  },
},
```

---

## 🎮 使用指南

### 交互方式

| 操作 | 效果 |
|------|------|
| **左键点击猫咪** | 猫咪舔一次爪，然后回到坐姿待机 |
| **左键按住拖拽** | 移动桌宠位置 |
| **右键点击** | 弹出菜单（切换性格 / 打开设置 / 退出） |
| **鼠标靠近** | 猫咪抬头看你（`look_at_user`，从坐姿待机素材制作的 2.4 秒动作） |
| **长时间不互动** | 有困倦素材时进入对应动作，缺少素材时安静坐着 |
| **Ctrl+Shift+D** | 切换调试面板（显示状态机内部参数） |
| **系统托盘双击** | 显示/聚焦桌宠窗口 |

### 调试面板

开启调试面板后，桌宠左上角会显示：
- 当前播放动作及其 category
- 当前性格
- Drive 参数（energy / curiosity / mood）
- Mode 权重（active / calm / sleepy）
- 待处理触发器数量

---

## 🛠️ 开发指南

### 架构约定

1. **pet/ 层不允许依赖 DOM 或 Tauri API**——保持纯逻辑，方便独立测试
2. **render/ 层不做决策**——只接收状态机指令并执行渲染
3. **ipc/ 层只做薄封装**——不含业务逻辑，只做参数包装和错误兜底
4. **数据配置与逻辑分离**——新增动作/性格/触发器只需在对应数据表中填一行

### 关键类型

- `Action` — 一段视频片段 + 调度元数据（category / pose / weight / duration）
- `Bridge` — 姿态过渡片段（from pose → to pose）
- `Drive` — 隐藏参数（energy / curiosity / mood，0-100）
- `ModeWeights` — 情绪权重（active / calm / sleepy）
- `Personality` — 性格预设（modeBias + actionBias 偏置乘子）
- `Trigger` — 触发器（事件 → 强制动作/类别）
- `PlayingItem` — 当前播放项（action 或 bridge）

### Git 提交规范

项目采用 [Conventional Commits](https://www.conventionalcommits.org/) 规范，详见 [docs/git-conventions.md](docs/git-conventions.md)。

提交格式：`<type>(<scope>): <中文描述>`

```bash
feat(pet): 加 active 类动作 stretch
fix(hit-test): alpha 阈值边界导致闪烁
perf(video): 预加载下一段 clip
```

---

## 📋 路线图

- [x] 核心状态机 + 视频播放架构
- [x] 透明穿透 + 拖拽
- [x] 右键菜单 + 性格切换
- [x] 系统托盘
- [x] 设置面板 + 素材管理
- [x] 窗口漫步
- [ ] 补齐全部动作素材（11 个动作 + 6 个过渡）
- [ ] 单元测试覆盖
- [ ] CI/CD 自动化
- [ ] 跨平台支持（macOS / Linux）
- [ ] 自动更新
- [ ] 更多性格与动作扩展

---

## 📄 许可证

*（待确定）*
