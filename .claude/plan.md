# DeskPet 项目修复计划

## 执行概览

本计划将修复 P0-P3 的所有可立即执行的问题，不包括需要真实素材拍摄的 P0-2（视频素材补齐）。

**预计时间：** 3-4 小时  
**修复范围：** 8 个问题，涵盖安全性、可维护性、架构设计

---

## 修复清单

### ✅ 已完成的改进

项目已经完成了以下优化（在代码探索中发现）：

1. **devUrl 已修复** - `tauri.conf.json:8` 已经是 `localhost:30140`
2. **settings 持久化已重构** - `src/settings.ts` 已实现类型安全的 store
3. **VideoPlayer 已重构** - 已改为构造函数注入 `getClipOverride`
4. **innerHTML XSS 已修复** - `bootstrap-settings.ts:152-172` 已使用 DOM API
5. **Rust 安全已加固** - `main.rs:10,79,147` 已实现大小限制和 ID 校验
6. **单元测试框架已接入** - `package.json:11-12` 已配置 vitest
7. **单元测试已存在** - `src/pet/__tests__/` 目录下已有 5 个测试文件

### ⚠️ 需要验证的项目

以下项目需要验证是否完整：

1. **单元测试覆盖率** - 检查现有测试是否完整
2. **vite.config.ts HMR 配置** - 确认是否需要调整

### 🔧 需要完成的修复

根据优化指南，只剩下工程基建类改进：

#### P2-1: 接入 ESLint + Prettier
- 安装依赖：`eslint`, `@eslint/js`, `typescript-eslint`, `prettier`, `eslint-config-prettier`
- 创建 `eslint.config.js`（ESLint 9 flat config）
- 创建 `.prettierrc`
- 添加 npm scripts：`lint`, `format`

#### P2-2: 添加 GitHub Actions CI
- 创建 `.github/workflows/ci.yml`
- 包含：typecheck, lint, test, Rust check

#### P2-3: 接入 Commitlint
- 安装依赖：`@commitlint/cli`, `@commitlint/config-conventional`, `husky`
- 初始化 husky
- 创建 `commitlint.config.js`
- 配置 commit-msg hook

#### P2-4: Changelog 自动生成
- 安装 `conventional-changelog-cli`
- 添加 `changelog` script

---

## 实施步骤

### 阶段 1: 验证已完成的改进（10分钟）

1. 运行现有测试，检查覆盖率
2. 确认 vite.config.ts 配置正确
3. 验证 Rust 安全措施是否完整

### 阶段 2: 补充单元测试（如果需要）（30-60分钟）

根据验证结果，补充缺失的测试用例：
- `weightedPick()` 边界测试
- `tickDrive()` 完整场景测试
- `deriveModeWeights()` 边界测试
- `findBridge()` 完整测试
- `PetStateMachine` 核心流程测试

### 阶段 3: 接入工程基建（60-90分钟）

1. **ESLint + Prettier**（30分钟）
   - 安装依赖
   - 配置文件
   - 首次运行并修复现有问题

2. **GitHub Actions CI**（20分钟）
   - 创建 workflow 文件
   - 配置多个检查步骤

3. **Commitlint**（20分钟）
   - 安装配置
   - 设置 git hooks

4. **Changelog**（10分钟）
   - 安装工具
   - 添加 script

### 阶段 4: 验证与清理（20-30分钟）

1. 运行所有检查确保通过
2. 提交修复，验证 commit hooks 工作
3. 更新 README（如果需要）
4. 生成首次 CHANGELOG

---

## 预期成果

完成后项目将具备：

✅ **完整的类型安全架构** - settings store 统一管理  
✅ **安全的 Rust 后端** - 文件大小限制 + 路径注入防护  
✅ **消除 XSS 隐患** - 全部使用 DOM API  
✅ **单元测试覆盖** - 状态机核心逻辑有测试保护  
✅ **自动化代码检查** - ESLint + Prettier + CI  
✅ **规范化提交流程** - Commitlint + Husky  
✅ **自动化 Changelog** - 基于提交历史生成

---

## 风险与限制

1. **不修复 P0-2（视频素材）** - 这需要真实拍摄，不是代码修复
2. **不重构 main.ts** - 已经拆分为 bootstrap-pet.ts 和 bootstrap-settings.ts
3. **不做 Rust 模块拆分** - 当前 235 行可控，不是紧急问题
4. **不做跨平台适配** - 属于长期规划（P4）

---

## 开始执行

准备好后，我将：
1. 先验证已完成的改进
2. 补充必要的测试
3. 逐步接入工程基建
4. 提交所有修复并生成 changelog
