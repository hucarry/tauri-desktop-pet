# DeskPet 优化建议手册

> 基于对项目全部源码的逐文件审查，按优先级整理的工程优化方案。  
> 每条建议包含：问题分析、具体改法、代码示例、预期收益。

---

## 目录

- [P0 — 阻塞性问题（必须立即修复）](#p0--阻塞性问题必须立即修复)
  - [P0-1 修复 devUrl 硬编码 IP](#p0-1-修复-devurl-硬编码-ip)
  - [P0-2 补齐视频素材](#p0-2-补齐视频素材)
  - [P0-3 添加单元测试](#p0-3-添加单元测试)
- [P1 — 可维护性改进（短期内应完成）](#p1--可维护性改进短期内应完成)
  - [P1-1 拆分 main.ts](#p1-1-拆分-maints)
  - [P1-2 统一设置持久化层](#p1-2-统一设置持久化层)
  - [P1-3 消除 VideoPlayer 的静态字段设计](#p1-3-消除-videoplayer-的静态字段设计)
  - [P1-4 设置页面 innerHTML XSS 隐患](#p1-4-设置页面-innerhtml-xss-隐患)
- [P2 — 工程基建（中期完善）](#p2--工程基建中期完善)
  - [P2-1 接入 ESLint + Prettier](#p2-1-接入-eslint--prettier)
  - [P2-2 添加 GitHub Actions CI](#p2-2-添加-github-actions-ci)
  - [P2-3 接入 Commitlint](#p2-3-接入-commitlint)
  - [P2-4 添加 Changelog 自动生成](#p2-4-添加-changelog-自动生成)
- [P3 — Rust 后端加固](#p3--rust-后端加固)
  - [P3-1 文件上传大小限制](#p3-1-文件上传大小限制)
  - [P3-2 ID 路径注入校验](#p3-2-id-路径注入校验)
  - [P3-3 Rust 端模块拆分](#p3-3-rust-端模块拆分)
- [P4 — 功能增强（长期规划）](#p4--功能增强长期规划)
  - [P4-1 Bridge 多跳寻路](#p4-1-bridge-多跳寻路)
  - [P4-2 跨平台适配](#p4-2-跨平台适配)
  - [P4-3 自动更新机制](#p4-3-自动更新机制)
  - [P4-4 性能监控 / Crash Report](#p4-4-性能监控--crash-report)
  - [P4-5 国际化](#p4-5-国际化)

---

## P0 — 阻塞性问题（必须立即修复）

### P0-1 修复 devUrl 硬编码 IP

**文件：** `src-tauri/tauri.conf.json` 第 8 行

**问题：** `devUrl` 写死了局域网 IP `192.168.9.101`。其他开发者克隆后无法 `tauri dev`，因为该 IP 不存在于他们的网络环境。

**修复：**

```diff
- "devUrl": "http://192.168.9.101:30140",
+ "devUrl": "http://localhost:30140",
```

同时检查 `vite.config.ts` 中的 HMR 配置：

```diff
  server: {
-   host: host,  // host = '0.0.0.0'
+   host: '0.0.0.0',
    port: 30140,
    strictPort: true,
-   hmr: { protocol: 'ws', host, port: 30141 },
+   hmr: { protocol: 'ws', host: 'localhost', port: 30141 },
```

> **注意：** `server.host` 保持 `0.0.0.0` 是可以的（允许局域网设备访问），但 HMR 和 devUrl 应该用 `localhost` 以确保本机开发体验。

**收益：** 任何开发者克隆即可运行，消除"在我机器上跑不起来"问题。

---

### P0-2 补齐视频素材

**现状：** 11 个动作定义中仅 2 个有真实素材（`idle_sit_loop.webm`、`lick_paw.webm`），1 个复用其他素材（`walk_step` 复用 `idle_sit_loop`），6 个过渡全部缺失。

**影响：** 桌宠行为极度单调。状态机的三层决策设计完全发挥不出来——因为大多数 category 的动作池几乎为空。

**实施方案：**

#### 阶段一：最小可玩集（4 个动作 + 2 个过渡）

先补齐以下素材，让三个 category 各有至少 1 个可用动作：

| 优先级 | 素材 | 类型 | 说明 |
|:------:|------|------|------|
| ★★★ | `yawn.webm` | sleepy 动作 | 让 sleepy category 有东西可选 |
| ★★★ | `look_around.webm` | calm 动作 | 丰富 calm 行为 |
| ★★☆ | `look_at_user.webm` | active 动作 | 让点击触发器生效 |
| ★★☆ | `stand_idle.webm` | active 动作 | active category 更多选择 |
| ★★☆ | `sit_to_lay.webm` | 过渡 | 连接 sit 和 lay 姿态 |
| ★★☆ | `lay_to_sit.webm` | 过渡 | 连接 lay 和 sit 姿态 |

#### 阶段二：完整体验集

补齐剩余素材：`idle_lay_loop`、`doze`、`sleep_loop`、其余 4 个过渡。

#### 素材制作流程

```powershell
# 1. 拍摄：固定机位，绿幕或纯色背景，确保姿态头尾一致
# 2. 抠像：After Effects / DaVinci Resolve 导出带 alpha 的 ProRes 4444 / MOV
# 3. 编码：使用项目自带脚本
.\tools\encode.ps1 -InputPath '猫打哈欠.mov' -Name yawn -Normalize
# 4. 更新配置：actions.ts 中对应条目的 weight 改为设计值（如 15）
# 5. 测试：tauri:dev 观察动作是否正常触发
```

**收益：** 状态机设计真正发挥作用，桌宠行为丰富自然。

---

### P0-3 添加单元测试

**现状：** 零测试。

**问题：** 状态机是项目核心，任何修改都可能引入回归。pet/ 目录下的代码全部是纯函数/纯类，不依赖 DOM 或 Tauri API，非常适合测试。

**方案：** 使用 [Vitest](https://vitest.dev/)（与 Vite 深度集成，零配置）。

#### 安装

```bash
npm install -D vitest
```

在 `package.json` 添加：

```json
"scripts": {
  "test": "vitest run",
  "test:watch": "vitest"
}
```

#### 需要测试的核心函数

| 函数/类 | 文件 | 测试要点 |
|---------|------|---------|
| `weightedPick()` | state-machine.ts | 空数组返回 undefined；单元素必返回；权重为 0 的跳过 |
| `tickDrive()` | drive.ts | 各种 TickContext 组合下参数变化方向正确；clamp 0-100 |
| `deriveModeWeights()` | drive.ts | energy=0→sleepy 最高；energy=100→active 最高；energy=50→calm 最高 |
| `findBridge()` | bridges.ts | 找到正确 bridge；找不到返回 undefined；from===to 返回 undefined |
| `getPersonality()` | personalities.ts | 已知 id 返回正确；未知 id 回退默认 |
| `getActionById()` | actions.ts | 找到/找不到 |
| `PetStateMachine` | state-machine.ts | onPlaybackEnded 后能切换；trigger 优先级排序；bridge 中间态 |

#### 示例测试

```typescript
// src/pet/__tests__/drive.test.ts
import { describe, it, expect } from 'vitest'
import { tickDrive, deriveModeWeights, INITIAL_DRIVE } from '../drive'
import type { TickContext } from '../types'

describe('deriveModeWeights', () => {
  it('energy=100 时 active 最高', () => {
    const w = deriveModeWeights({ energy: 100, curiosity: 50, mood: 50 })
    expect(w.active).toBeGreaterThan(w.calm)
    expect(w.active).toBeGreaterThan(w.sleepy)
  })

  it('energy=0 时 sleepy 最高', () => {
    const w = deriveModeWeights({ energy: 0, curiosity: 50, mood: 50 })
    expect(w.sleepy).toBeGreaterThan(w.calm)
    expect(w.sleepy).toBeGreaterThan(w.active)
  })

  it('energy=50 时 calm 最高', () => {
    const w = deriveModeWeights({ energy: 50, curiosity: 50, mood: 50 })
    expect(w.calm).toBeGreaterThanOrEqual(w.active)
    expect(w.calm).toBeGreaterThanOrEqual(w.sleepy)
  })
})

describe('tickDrive', () => {
  const baseCtx: TickContext = {
    msSinceLastInteraction: 1000,
    mouseNearby: false,
    justInteracted: false,
    hourOfDay: 14,
  }

  it('互动时 energy 上升', () => {
    const d = tickDrive(INITIAL_DRIVE, { ...baseCtx, justInteracted: true })
    expect(d.energy).toBeGreaterThan(INITIAL_DRIVE.energy)
  })

  it('无互动时 energy 缓慢下降', () => {
    const d = tickDrive(INITIAL_DRIVE, baseCtx)
    expect(d.energy).toBeLessThan(INITIAL_DRIVE.energy)
  })

  it('夜间 energy 衰减更快', () => {
    const day = tickDrive(INITIAL_DRIVE, { ...baseCtx, hourOfDay: 14 })
    const night = tickDrive(INITIAL_DRIVE, { ...baseCtx, hourOfDay: 23 })
    expect(night.energy).toBeLessThan(day.energy)
  })

  it('鼠标靠近时 curiosity 上升', () => {
    const d = tickDrive(INITIAL_DRIVE, { ...baseCtx, mouseNearby: true })
    expect(d.curiosity).toBeGreaterThan(
      tickDrive(INITIAL_DRIVE, baseCtx).curiosity
    )
  })

  it('所有值 clamp 在 0-100', () => {
    const extreme = { energy: 100, curiosity: 100, mood: 100 }
    const d = tickDrive(extreme, { ...baseCtx, justInteracted: true })
    expect(d.energy).toBeLessThanOrEqual(100)
    expect(d.curiosity).toBeLessThanOrEqual(100)
    expect(d.mood).toBeLessThanOrEqual(100)
  })
})
```

```typescript
// src/pet/__tests__/bridges.test.ts
import { describe, it, expect } from 'vitest'
import { findBridge } from '../bridges'

describe('findBridge', () => {
  it('sit → lay 找到 sit_to_lay', () => {
    const b = findBridge('sit', 'lay')
    expect(b).toBeDefined()
    expect(b!.id).toBe('sit_to_lay')
  })

  it('同姿态返回 undefined', () => {
    expect(findBridge('sit', 'sit')).toBeUndefined()
  })

  it('无直连 bridge 返回 undefined', () => {
    // sit → curl 没有直连 bridge
    expect(findBridge('sit', 'curl')).toBeUndefined()
  })
})
```

**收益：** 状态机任何改动都有回归保护网。核心逻辑约 500 行，预计 2-3 小时即可达到 80% 覆盖率。

---

## P1 — 可维护性改进（短期内应完成）

### P1-1 拆分 main.ts

**问题：** `main.ts` 有 440 行，混合了三个完全不同的职责：
1. 桌宠主窗口 bootstrap（L45-L201）
2. 设置页面 bootstrap（L203-L408）
3. 调试渲染 + 路由判断（L410-L440）

**方案：** 拆分为 3 个文件：

```
src/
├── main.ts              # 仅做路由判断，<20 行
├── bootstrap-pet.ts     # 桌宠主窗口组装逻辑
├── bootstrap-settings.ts # 设置页面逻辑
└── ...
```

#### 拆分后的 main.ts

```typescript
// src/main.ts — 入口路由，极简
import './style.css'

function checkRoute(): void {
  const page = new URLSearchParams(window.location.search).get('page')
  if (page === 'settings') {
    import('./bootstrap-settings').then(m => m.bootstrapSettings()).catch(console.error)
  } else {
    import('./bootstrap-pet').then(m => m.bootstrapPet()).catch(console.error)
  }
}

checkRoute()
```

**额外好处：** 使用动态 `import()` 后，设置页面的代码不会被打包进桌宠主窗口的 chunk，减小初始加载体积。

**收益：** 职责清晰，每个文件 < 200 行，修改设置页面不影响主窗口逻辑。

---

### P1-2 统一设置持久化层

**问题：** 设置项散落在代码各处，用字符串 key 直接访问 `localStorage`：

```typescript
// main.ts 中至少出现了 6 次这样的代码：
localStorage.getItem('deskpet_personality') || 'lazy'
localStorage.getItem('deskpet_always_on_top') !== 'false'
localStorage.getItem('deskpet_show_debug') === 'true'
localStorage.setItem('deskpet_personality', id)
localStorage.setItem('deskpet_always_on_top', val ? 'true' : 'false')
localStorage.setItem('deskpet_show_debug', (!targetState).toString())
```

字符串 key 散落各处，容易拼错、类型不安全。

**方案：** 创建一个类型安全的 settings store：

```typescript
// src/settings.ts
export interface Settings {
  personality: string
  alwaysOnTop: boolean
  showDebug: boolean
}

const DEFAULTS: Settings = {
  personality: 'lazy',
  alwaysOnTop: true,
  showDebug: false,
}

const PREFIX = 'deskpet_'

function readKey<K extends keyof Settings>(key: K): Settings[K] {
  const raw = localStorage.getItem(PREFIX + key)
  if (raw === null) return DEFAULTS[key]

  const def = DEFAULTS[key]
  if (typeof def === 'boolean') return (raw === 'true') as Settings[K]
  return raw as Settings[K]
}

function writeKey<K extends keyof Settings>(key: K, value: Settings[K]): void {
  localStorage.setItem(PREFIX + key, String(value))
}

export const settings = {
  get<K extends keyof Settings>(key: K): Settings[K] {
    return readKey(key)
  },
  set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    writeKey(key, value)
  },
}
```

**使用：**

```typescript
// 之前：
const personality = localStorage.getItem('deskpet_personality') || 'lazy'
// 之后：
const personality = settings.get('personality')

// 之前：
localStorage.setItem('deskpet_always_on_top', val ? 'true' : 'false')
// 之后：
settings.set('alwaysOnTop', val)
```

**收益：** 类型安全、集中管理、默认值统一、key 不会拼错。

---

### P1-3 消除 VideoPlayer 的静态字段设计

**问题：** `VideoPlayer.getClipOverride` 是一个静态字段：

```typescript
// video-player.ts L26
public static getClipOverride: ((id: string) => string | undefined) | null = null
```

这与整个项目依赖注入风格的设计不一致。静态字段是隐式的全局状态。

**修复：** 改为构造函数注入：

```typescript
export interface VideoPlayerCallbacks {
  onEnded: () => void
  /** 查询素材覆盖，返回 URL 则使用自定义素材 */
  getClipOverride?: (id: string) => string | undefined
}

export class VideoPlayer {
  constructor(
    private videoEl: HTMLVideoElement,
    private callbacks: VideoPlayerCallbacks,
  ) { /* ... */ }

  play(item: PlayingItem): void {
    let clip = item.kind === 'action' ? item.action.clip : item.bridge.clip
    if (item.kind === 'action' && this.callbacks.getClipOverride) {
      const override = this.callbacks.getClipOverride(item.action.id)
      if (override) clip = override
    }
    // ...
  }
}
```

**收益：** 消除全局状态，对齐项目其他模块的设计风格，方便测试时 mock。

---

### P1-4 设置页面 innerHTML XSS 隐患

**问题：** `main.ts` L316-L321 使用 `innerHTML` 拼接 `action.id` 和 `action.category`：

```typescript
headerDiv.innerHTML = `
  <div class="action-info">
    <span class="action-id">${action.id}</span>
    <span class="action-category">分类: ${action.category} | 起始姿态: ${action.startPose}</span>
  </div>
  <span class="status-badge ${statusClass}">${statusText}</span>
`
```

当前 action.id 来自硬编码的 `ACTIONS` 数组（安全），但如果将来支持用户自定义动作 ID，这就是 XSS 漏洞。

**修复：** 用 `textContent` + DOM API 替代 `innerHTML`：

```typescript
const idSpan = document.createElement('span')
idSpan.className = 'action-id'
idSpan.textContent = action.id

const categorySpan = document.createElement('span')
categorySpan.className = 'action-category'
categorySpan.textContent = `分类: ${action.category} | 起始姿态: ${action.startPose}`

const infoDiv = document.createElement('div')
infoDiv.className = 'action-info'
infoDiv.append(idSpan, categorySpan)

const badge = document.createElement('span')
badge.className = `status-badge ${statusClass}`
badge.textContent = statusText

headerDiv.append(infoDiv, badge)
```

**收益：** 彻底消除 XSS 风险，代码意图更清晰。

---

## P2 — 工程基建（中期完善）

### P2-1 接入 ESLint + Prettier

**问题：** 没有代码风格自动化工具。虽然 4 次提交还看不出问题，但项目扩大后必然出现风格不一致。

**方案：**

```bash
# ESLint 9 flat config + TypeScript
npm install -D eslint @eslint/js typescript-eslint

# Prettier
npm install -D prettier eslint-config-prettier
```

创建 `eslint.config.js`（ESLint 9 flat config）：

```javascript
import eslint from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/explicit-function-return-type': 'off',
    },
  },
  { ignores: ['dist/', 'node_modules/', 'src-tauri/'] },
)
```

在 `package.json` 添加：

```json
"scripts": {
  "lint": "eslint src/",
  "format": "prettier --write 'src/**/*.{ts,css,html}'"
}
```

**收益：** 代码风格自动统一，CI 中可做强制检查。

---

### P2-2 添加 GitHub Actions CI

**问题：** 没有自动化 CI。`git-conventions.md` 中定义了 pre-commit 自查清单，但全靠人工执行。

**方案：** 创建 `.github/workflows/ci.yml`：

```yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  check:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
          cache-dependency-path: tauri-pet/package-lock.json

      - uses: dtolnay/rust-toolchain@stable

      - name: Install frontend deps
        working-directory: tauri-pet
        run: npm ci

      - name: TypeScript typecheck
        working-directory: tauri-pet
        run: npm run typecheck

      - name: ESLint
        working-directory: tauri-pet
        run: npm run lint

      - name: Unit tests
        working-directory: tauri-pet
        run: npm test

      - name: Rust check
        working-directory: tauri-pet/src-tauri
        run: cargo check
```

**收益：** 每次 push/PR 自动验证，防止回归。

---

### P2-3 接入 Commitlint

**问题：** `git-conventions.md` 定义了 Conventional Commits 规范，但没有自动校验工具。

**方案：**

```bash
npm install -D @commitlint/cli @commitlint/config-conventional husky
npx husky init
echo "npx --no -- commitlint --edit \$1" > .husky/commit-msg
```

创建 `commitlint.config.js`：

```javascript
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [1, 'always', [
      'pet', 'render', 'ipc', 'tauri', 'encode', 'assets', 'style', 'build', 'docs',
    ]],
  },
}
```

**收益：** 提交格式自动校验，与 `git-conventions.md` 规范完全对齐。

---

### P2-4 添加 Changelog 自动生成

**问题：** `git-conventions.md` 提到了 changelog 自动生成，但实际未接入。

**方案：** 使用 [conventional-changelog-cli](https://github.com/conventional-changelog/conventional-changelog)：

```bash
npm install -D conventional-changelog-cli
```

在 `package.json` 添加：

```json
"scripts": {
  "changelog": "conventional-changelog -p angular -i CHANGELOG.md -s"
}
```

每次发布前运行 `npm run changelog` 自动生成变更日志。

**收益：** 版本发布时自动生成结构化的 CHANGELOG。

---

## P3 — Rust 后端加固

### P3-1 文件上传大小限制

**问题：** `save_custom_clip` 命令接收 `Vec<u8>`，没有大小限制。恶意或意外的超大文件会吃掉进程内存。

**文件：** `src-tauri/src/main.rs` L76

**修复：**

```rust
const MAX_CLIP_SIZE: usize = 50 * 1024 * 1024; // 50 MB

#[tauri::command]
fn save_custom_clip(app_handle: tauri::AppHandle, id: String, bytes: Vec<u8>) -> Result<String, String> {
    if bytes.len() > MAX_CLIP_SIZE {
        return Err(format!(
            "文件太大：{:.1} MB，上限 {} MB",
            bytes.len() as f64 / 1024.0 / 1024.0,
            MAX_CLIP_SIZE / 1024 / 1024,
        ));
    }
    // ... 原有逻辑
}
```

**收益：** 防止内存耗尽。

---

### P3-2 ID 路径注入校验

**问题：** `id` 参数直接拼成文件名 `format!("{}.webm", id)`。如果 id 包含 `../` 或其他路径分隔符，可能写入预期目录之外的位置。

**文件：** `src-tauri/src/main.rs` L76, L92

**修复：**

```rust
/// 校验 action id：仅允许字母、数字、下划线、连字符
fn validate_clip_id(id: &str) -> Result<(), String> {
    if id.is_empty() {
        return Err("动作 ID 不能为空".into());
    }
    if id.len() > 64 {
        return Err("动作 ID 过长（上限 64 字符）".into());
    }
    if !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err(format!("动作 ID 包含非法字符：'{}'（仅允许字母、数字、下划线、连字符）", id));
    }
    Ok(())
}

#[tauri::command]
fn save_custom_clip(app_handle: tauri::AppHandle, id: String, bytes: Vec<u8>) -> Result<String, String> {
    validate_clip_id(&id)?;
    // ... 原有逻辑
}

#[tauri::command]
fn delete_custom_clip(app_handle: tauri::AppHandle, id: String) -> Result<(), String> {
    validate_clip_id(&id)?;
    // ... 原有逻辑
}
```

**收益：** 彻底消除路径注入风险。

---

### P3-3 Rust 端模块拆分

**问题：** 所有 Rust 逻辑都在 `main.rs` 一个文件中（203 行）。目前还可控，但随着功能增加会变得臃肿。

**方案：**

```
src-tauri/src/
├── main.rs           # 仅 Tauri Builder 配置 + setup
├── commands.rs       # 所有 #[tauri::command] 函数
├── tray.rs           # 系统托盘创建 + 事件处理
└── clip_manager.rs   # 自定义素材的文件管理逻辑
```

**收益：** 职责清晰，每个文件 < 100 行。

---

## P4 — 功能增强（长期规划）

### P4-1 Bridge 多跳寻路

**问题：** `findBridge()` 只做一跳查找。如果 sit → curl 没有直连 bridge，但存在 sit → lay → curl 的路径，当前会硬切（视觉跳变）。

**方案：** 使用 BFS 在 bridge 图中寻找最短跳数路径：

```typescript
export function findBridgePath(
  from: AnchorPose,
  to: AnchorPose,
): Bridge[] | undefined {
  if (from === to) return undefined

  // BFS
  const queue: { pose: AnchorPose; path: Bridge[] }[] = [{ pose: from, path: [] }]
  const visited = new Set<AnchorPose>([from])

  while (queue.length > 0) {
    const { pose, path } = queue.shift()!
    for (const bridge of BRIDGES) {
      if (bridge.startPose !== pose || visited.has(bridge.endPose)) continue
      const newPath = [...path, bridge]
      if (bridge.endPose === to) return newPath
      visited.add(bridge.endPose)
      queue.push({ pose: bridge.endPose, path: newPath })
    }
  }

  return undefined // 无法到达
}
```

**注意：** 需要修改 `state-machine.ts` 中的 `transitionTo` 方法，支持依次播放多个 bridge。

**收益：** 消除姿态切换时的视觉跳变。

---

### P4-2 跨平台适配

**现状：** `tauri.conf.json` 仅配置了 `.ico` 图标，HitTest 使用的 `GetCursorPos` 是 Windows API。

**需要做的：**

| 平台 | 改动 |
|------|------|
| macOS | 添加 `.icns` 图标；测试 `set_ignore_cursor_events` 在 macOS 上的行为 |
| Linux | 添加 `.png` 图标；确认 Wayland/X11 下透明窗口和穿透是否正常 |
| 通用 | `hit-test.ts` 的 `get_cursor_in_window` 需要确认 Rust 侧跨平台兼容 |

**收益：** 覆盖更多用户群。

---

### P4-3 自动更新机制

**方案：** 使用 Tauri 内置的 [Updater 插件](https://v2.tauri.app/plugin/updater/)：

```bash
npm run tauri add updater
```

在 `tauri.conf.json` 中配置更新源（GitHub Releases / 自建服务器）。

**收益：** 用户无需手动下载新版本。

---

### P4-4 性能监控 / Crash Report

**问题：** 所有错误都是 `console.warn`。用户看不到控制台。

**方案：**

1. **前端：** 添加全局 `window.onerror` 和 `window.onunhandledrejection`，将错误写入本地日志文件（通过 Tauri IPC）
2. **Rust 端：** 添加日志文件输出（`tracing` 或 `log` crate + `fern`）
3. **可选：** 接入 [Sentry](https://sentry.io/) 等第三方错误上报服务

**收益：** 用户遇到问题时能提供日志，开发者能远程诊断。

---

### P4-5 国际化

**现状：** 所有 UI 文本硬编码中文。

**方案：** 抽取翻译键到 JSON 文件，使用简单的 i18n 函数：

```typescript
// i18n/zh-CN.json
{
  "personality.lazy": "懒猫",
  "personality.curious": "好奇",
  "personality.aloof": "高冷",
  "menu.settings": "桌宠设置 · 素材库",
  "menu.quit": "退出"
}
```

**收益：** 支持多语言用户，方便社区贡献翻译。

---

## 📊 实施节奏建议

```mermaid
gantt
    title DeskPet 优化路线图
    dateFormat  YYYY-MM-DD
    section P0 阻塞性
    修复 devUrl 硬编码     :done, p0-1, 2026-07-08, 1d
    补齐最小可玩素材集      :active, p0-2, 2026-07-08, 14d
    添加单元测试            :p0-3, 2026-07-08, 3d
    section P1 可维护性
    拆分 main.ts            :p1-1, after p0-3, 2d
    统一设置持久化          :p1-2, after p1-1, 1d
    消除静态字段            :p1-3, after p1-2, 1d
    修复 innerHTML          :p1-4, after p1-3, 1d
    section P2 工程基建
    ESLint + Prettier       :p2-1, after p1-4, 1d
    GitHub Actions CI       :p2-2, after p2-1, 1d
    Commitlint + Husky      :p2-3, after p2-2, 1d
    section P3 Rust 加固
    文件大小限制 + ID 校验  :p3-1, after p2-3, 1d
    Rust 模块拆分           :p3-2, after p3-1, 2d
    section P4 功能增强
    Bridge 多跳寻路         :p4-1, after p3-2, 2d
    跨平台适配              :p4-2, after p4-1, 7d
```

---

> **总结：** P0 和 P1 是近期应专注的方向——修复硬编码 IP、补齐素材、添加测试、拆分 main.ts。这些改动的成本不高但收益显著。P2 的工程基建是项目"正规化"的关键步骤。P3/P4 可以在前面做好后逐步推进。
