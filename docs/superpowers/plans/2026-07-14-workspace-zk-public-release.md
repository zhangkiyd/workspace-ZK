# workspace-ZK 公开发布实现计划

> **面向 AI 代理的工作者：** 必需子技能：使用 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐任务实现此计划。步骤使用复选框（`- [ ]`）语法来跟踪进度。

**目标：** 将现有本地管理台脱敏、重新定位为 workspace-ZK，并安全发布到公开 GitHub 仓库。

**架构：** 保留现有 Vite 本地 API 和 React 管理台。Session 与 Skill 继续直接读取本机目录；新增独立 Skill 删除模块承载路径校验，GitHub 项目管理只交付详细路线图，不在本次接入远程 API。

**技术栈：** React 19、TypeScript、Vite 6、Node.js 内置测试、GitHub CLI。

---

### 任务 1：补齐 Skill 安全删除

**文件：**
- 创建：`scripts/skill-delete.cjs`
- 创建：`scripts/skill-delete.test.mjs`
- 修改：`scripts/skill-manager-ui.test.mjs`
- 修改：`vite.config.ts`
- 修改：`src/App.tsx`

- [ ] 先编写测试，覆盖目录 Skill、单文件 Skill、系统目录保护和越界路径。
- [ ] 运行 `node --test scripts/skill-delete.test.mjs scripts/skill-manager-ui.test.mjs`，确认新增测试因能力缺失而失败。
- [ ] 实现删除模块、`POST /api/skills/delete` 和带确认提示的界面按钮。
- [ ] 重跑测试，预期全部通过。

### 任务 2：公开仓库脱敏与定位

**文件：**
- 修改：`.gitignore`
- 修改：`package.json`
- 修改：`index.html`
- 修改：`src/App.tsx`
- 修改：`src/data/novel.ts`
- 创建：`LICENSE`

- [ ] 忽略个人稿件、状态、备份和个人脚本，但不删除本地文件。
- [ ] 移除前端源码中的个人绝对路径，默认扫描当前工作区。
- [ ] 将包名和浏览器标题改为 `workspace-ZK`，增加公开许可证。
- [ ] 运行敏感信息扫描，预期待提交文件中没有个人路径和凭据。

### 任务 3：编写公开文档

**文件：**
- 修改：`README.md`
- 创建：`docs/github-project-management.md`

- [ ] README 详细说明 Session 查询、恢复、重命名、绑定和删除。
- [ ] README 详细说明 Skill 来源扫描、查看、重复识别和受保护删除。
- [ ] 将小说与 CC Switch 放入扩展模块章节，不作为项目主线。
- [ ] 写出基于 `gh` CLI、Projects v2 和 Session 关联的分阶段 GitHub 管理方案。

### 任务 4：验证并发布

**文件：**
- 提交所有允许公开的文件。

- [ ] 运行 `node --test scripts/*.test.mjs`，预期零失败。
- [ ] 运行 `npm run build`，预期退出码为 0。
- [ ] 使用 `git status --short --ignored` 和 `git grep` 核对公开边界。
- [ ] 创建首个提交，并通过 `gh repo create workspace-ZK --public --source=. --remote=origin --push` 创建并推送仓库。
- [ ] 使用 `gh repo view` 与 `git status` 验证远程地址、可见性和分支状态。
