# Git 协作规范

> 适用范围：DeskPet 项目（Tauri 2 + Vite + TypeScript + Rust）
> 风格：Conventional Commits + 简化分支模型 + 语义化版本

---

## 1. 提交信息（Commit Message）

### 1.1 标题格式

```
<type>(<scope>): <subject>
```

- **type**：变更类别，必填，小写英文
- **scope**：影响范围，可选，用本项目模块名（见 1.3）
- **subject**：中文描述，≤ 50 字，结尾不加句号
- 标题与正文之间空一行，正文每行 ≤ 72 字

### 1.2 type 清单

| type       | 用途                                       | 示例                                       |
| ---------- | ------------------------------------------ | ------------------------------------------ |
| `feat`     | 新功能                                     | `feat(state): 加 active 类动作 stretch`    |
| `fix`      | 修 bug                                     | `fix(hit-test): alpha 阈值边界导致闪烁`    |
| `perf`     | 性能优化（不改变行为）                     | `perf(video): 预加载下一段 clip`           |
| `refactor` | 重构（不改功能也不修 bug）                 | `refactor(pet): 抽离 ModeWeights 计算`     |
| `style`    | 代码风格（空格 / 分号 / 格式化）           | `style: prettier 统一 ts 格式`             |
| `docs`     | 文档                                       | `docs: 补充 encode.ps1 用法`               |
| `test`     | 加 / 改测试                                | `test(state): 覆盖空 pool 兜底`            |
| `build`    | 构建系统 / 依赖                            | `build: 升级 tauri 到 2.1`                 |
| `ci`       | CI 配置                                    | `ci: 加 typecheck workflow`                |
| `chore`    | 杂项（不属于以上任一类）                   | `chore: 更新 .gitignore`                   |
| `revert`   | 回滚                                       | `revert: 撤回 #abcd1234`                   |

### 1.3 scope 清单（DeskPet 项目）

| scope         | 对应代码                                       |
| ------------- | ---------------------------------------------- |
| `pet`         | `src/pet/*`（状态机 / actions / drive 等）     |
| `render`      | `src/render/*`（video / hit-test / context-menu / input）|
| `ipc`         | `src/ipc/*`、`src-tauri/src/main.rs` 命令      |
| `tauri`       | `src-tauri/tauri.conf.json` / capabilities     |
| `encode`      | `tools/encode.ps1` 编码流水线                  |
| `assets`      | `public/assets/*` 视频素材本身                 |
| `style`       | CSS / 视觉                                     |
| `build`       | `vite.config.ts` / `tsconfig.*` / `Cargo.toml` |
| `docs`        | `docs/*` 与 README                             |
| `ci`          | `.github/workflows/*`                          |
| `lint`        | ESLint / Prettier / Commitlint 配置            |

scope 没有合适的就**省略**，不要硬凑。

### 1.4 正文（body）

回答 "为什么" 而不是 "做了什么"。差异看 diff，原因看正文。

```
fix(render): 拖动时偶发 click 触发

Tauri 的 startDragging 在鼠标未移动时不消费事件，
导致快速点按也会落入 click 分支重新切动作。
改为：mousedown 记录起点，mouseup 时若位移 > 4px 视为拖动，跳过 click。
```

### 1.5 BREAKING CHANGE

破坏性变更必须在 footer 显式标记：

```
refactor(pet)!: ACTIONS 表结构调整

BREAKING CHANGE: clip 字段从 string 改为 { src, weight }；
旧的 actions.ts 需要按 README 里的迁移指南改一遍。
```

或在 type 后加 `!`：`refactor(pet)!: ...`

### 1.6 反例

```
update                     # 没说做了什么
fix bug                    # 哪个 bug
修改 hit-test              # 没 type，没说原因
WIP                        # 永远不要 commit WIP 到主分支
```

---

## 2. 分支模型

简化到只有两类分支（个人项目 / 小团队）：

### 2.1 长期分支

- **`main`**：始终可发布。任何时刻 `git checkout main && npm run tauri:dev` 都能正常跑起来。

### 2.2 临时分支

按 `<type>/<short-desc>` 命名，全小写，连字符分隔：

```
feat/active-actions
feat/system-tray
fix/drag-click-conflict
refactor/state-machine-split
docs/encode-readme
chore/upgrade-tauri-2.1
```

合入 `main` 后 **立即删除**，不留尸体分支。

### 2.3 合并策略

- **小特性 / 单提交**：`git merge --ff-only`（保持线性历史）
- **多提交特性**：`git merge --squash` 或 PR 时 "Squash and merge"
- **不要 `git merge --no-ff`**（个人项目会让历史发散难读）

### 2.4 rebase 还是 merge

- 自己的 feature 分支同步 `main` 的最新变更：**rebase**
  ```bash
  git fetch origin
  git rebase origin/main
  ```
- 已经 push 给别人 review 过的提交：**不再 rebase**（避免 force-push 别人的本地变更）

---

## 3. 标签 / 版本

遵循 [SemVer 2.0](https://semver.org/lang/zh-CN/)：`MAJOR.MINOR.PATCH`

| 段          | 何时增                                           |
| ----------- | ------------------------------------------------ |
| **MAJOR**   | 不向下兼容（如：素材格式变 / IPC 协议改）        |
| **MINOR**   | 新增功能但兼容（如：加新动作 / 新性格）          |
| **PATCH**   | 修 bug、性能优化、文档                           |

### 3.1 打标签与版本同步

发布新版本前，先同步以下三处版本号：

- `tauri-pet/package.json` → `"version"`
- `tauri-pet/src-tauri/Cargo.toml` → `version`
- `tauri-pet/src-tauri/tauri.conf.json` → `"version"`

然后生成变更日志并打标签：

```bash
cd tauri-pet && npm run changelog
git tag -a v0.2.0 -m "v0.2.0 加入 active 类动作"
git push origin v0.2.0
```

### 3.2 预发布版本

```
v0.3.0-alpha.1   # 内测
v0.3.0-beta.1    # 公测
v0.3.0-rc.1      # 候选发布
v0.3.0           # 正式
```

---

## 4. 提交粒度

> **一次提交 = 一个完整的、可独立回滚的逻辑变更**

### ✅ 好

```
feat(pet): 加 active 类动作 stretch
feat(pet): walk 动作复用 stretch 的过渡
docs(pet): actions.ts 加权重设计说明
```

### ❌ 坏

```
update                    # 改了一堆不相关的东西
feat: 加 stretch + 修 hit-test 闪烁 + 改了 CSS
WIP 1                     # 半成品状态
WIP 2
WIP 3 终于好了
```

### 大变更拆分技巧

如果一次改动太大，commit 前用：

```bash
git add -p          # 交互式选 hunk，把无关变更分成多次提交
git stash           # 把暂时不想提交的部分藏起来
```

---

## 5. .gitignore 维护

新增需要忽略的产物时，在 `.gitignore` 顶部分类追加，**保持注释分组清晰**。

绝对不要 commit：

- `node_modules/` / `target/` / `dist/`
- `.env` / `*.key` / `*.token`
- 编辑器临时文件（`.vscode/`、`.idea/`）
- 大体积原始素材（`*.mov` 源文件）

可以 commit：

- 锁文件（`package-lock.json` / `Cargo.lock`）
- 编码后的资源（`public/assets/clips/*.webm`，体积 < 5MB）
- 配置（`tauri.conf.json`、capabilities、tsconfig）

如果 webm 资源累积超过 50 MB，再迁移到 [Git LFS](https://git-lfs.com/)。

---

## 6. Pre-commit 自动化门禁与自查清单

项目已接入 Husky + Commitlint：

- `.husky/pre-commit`：自动运行 `typecheck`、`lint`、`format:check`、`npm test`
- `.husky/commit-msg`：自动运行 `commitlint` 校验提交信息格式

push 前额外自查：

- [ ] `cargo check` 与 `cargo test` 通过（`src-tauri/` 改动时）
- [ ] `npm run tauri:dev` 能正常启动，无 console 报错
- [ ] 没有把 `console.log` / `dbg!()` 调试代码提交进来
- [ ] 没有把 `.mov` 源文件、临时 `.webm`、`target/` 等大文件意外提交

---

## 7. 常用命令速查

```bash
# 修改最近一次未推送的提交（commit message 写错了）
git commit --amend

# 把临时改动放一边、切分支
git stash push -m "调试 hit-test"
git checkout main
# 回来再继续
git stash pop

# 查看某文件的修改历史
git log --follow -p -- tauri-pet/src/pet/state-machine.ts

# 找哪次提交引入了 bug（二分查找）
git bisect start
git bisect bad
git bisect good v0.1.0

# 撤销已推送的提交（生成反向提交，安全）
git revert <commit-hash>

# 撤销本地未推送的最后 N 次提交，但保留改动
git reset --soft HEAD~N

# 看本地与远程差几个提交
git log --oneline origin/main..HEAD
```

---

## 8. 示例：一次完整工作流

```bash
# 1. 同步 main
git checkout main
git pull --ff-only

# 2. 开新分支
git checkout -b feat/system-tray

# 3. 边写边小步提交
git add -p
git commit -m "feat(tauri): 加托盘图标基础结构"
git commit -m "feat(tauri): 托盘菜单接 closePetWindow"
git commit -m "docs(tauri): README 加托盘说明"

# 4. 同步 main 最新变更（如果久没合）
git fetch origin
git rebase origin/main

# 5. 推送 + 合入 main
git push -u origin feat/system-tray
# （如果有远程协作平台，开 PR）
# 个人项目可以直接：
git checkout main
git merge --ff-only feat/system-tray
git push origin main
git branch -d feat/system-tray
git push origin --delete feat/system-tray
```

---

## 附：与传统中文 commit 习惯的差异

很多老项目用 `添加了xxx` / `修改了xxx` / `[FIX]xxx` 这类自由格式。
本规范坚持 type 用英文小写，理由：

1. 工具友好（changelog 自动生成、CI 校验都依赖 type 在固定位置）
2. 跨语言团队协作零摩擦
3. type 之后的描述全用中文，可读性不损失

项目已通过 [`commitlint`](https://commitlint.js.org/) + Husky 强制校验，配置文件见 `tauri-pet/commitlint.config.js`。
