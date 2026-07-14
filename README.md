# workspace-ZK

`workspace-ZK` 是一个 local-first 的 AI 工作区管理台。它直接读取本机 Codex Session 与 Codex/Claude Skill 文件，让分散在命令行、项目目录和全局目录中的工作上下文可以被查询、恢复和维护。

当前核心是两件事：

- Codex Session 管理
- Codex / Claude Skill 管理

GitHub 项目管理是下一阶段主线，方案已经确定但尚未实现。小说工作台、CC Switch 配置同步和模型连接诊断属于扩展模块，用来验证管理台可以承载彼此无关的专业工作流，并不是项目的固定边界。

## 当前状态

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| Codex Session 管理 | 可用 | 查询、筛选、重命名、恢复命令、绑定、单个/批量删除 |
| Codex / Claude Skill 管理 | 可用 | 多目录扫描、原文查看、重复识别、安全删除 |
| CC Switch 同步与模型诊断 | 可用 | 读取本机配置、获取模型列表、发送真实模型请求 |
| 小说 Markdown 工作台 | 扩展示例 | 扫描大纲、正文、设定、追踪和发布信息 |
| GitHub 项目管理 | 待开发 | 仓库、Issue、PR、Actions、Projects v2 与 Session 关联 |

## 为什么是本地管理台

Codex Session、Skill 和模型配置都包含大量本机上下文。`workspace-ZK` 的本地 API 只绑定 `127.0.0.1`，数据默认不上传，也不会要求你把 GitHub Token 或模型密钥重新保存到项目配置里。

浏览器界面负责展示和确认，本地 Vite API 负责读取真实文件、执行必要的文件操作。它不是托管服务，关闭本地进程后，网页本身不能继续访问这些目录。

## Codex Session 管理

管理台从以下位置建立 Session 索引：

```text
~/.codex/session_index.jsonl
~/.codex/sessions/**/*.jsonl
```

它只从 Session 文件中提取管理所需的元数据：

- Session ID
- 会话标题
- 最后更新时间
- 原始工作路径 `cwd`
- 第一条有效用户消息生成的回退标题

### ID 查询与筛选

Session 页面支持：

- 按标题、Session ID 或工作路径搜索
- 按工作路径下拉筛选
- 查看完整 Session ID
- 按更新时间排序
- 多选当前筛选结果进行批量操作

标题索引缺失时，管理台会读取 Session 中第一条有效用户消息生成短标题，并忽略环境上下文、AGENTS 指令等不适合作为标题的内容。

### 恢复 Session

选中 Session 后可以复制两种恢复方式。

在 Codex 交互界面中使用：

```text
/resume <session-id>
```

在系统 Terminal 中使用：

```bash
codex resume --all -C '/原工作路径' '<session-id>'
```

`-C` 会把 Codex 恢复到 Session 原来的工作目录；`--all` 允许从完整本地 Session 索引中查找。管理台只生成并复制命令，不会把 Session 内容发送到其他服务。

### 重命名与绑定

重命名会更新 `~/.codex/session_index.jsonl` 中对应记录，并增加 `codex_console_custom_thread_name` 标记，避免下次扫描又被自动标题覆盖。

扩展模块可以将自己的工作目录绑定到一个 Session ID。例如小说模块可以给每本书绑定长期 Codex 对话，之后生成带正确 `cwd` 和 ID 的恢复命令。绑定数据保存在 `.local/`，不会进入 Git。

### 删除 Session

支持单个删除和批量删除。删除动作会同时处理：

- `~/.codex/sessions/` 下匹配 ID 的 JSONL 文件
- `~/.codex/session_index.jsonl` 中匹配 ID 的索引记录

删除不可恢复。实现会校验 Session ID，并拒绝删除 `~/.codex/sessions` 之外的文件；界面在执行前也会显示会话标题和 ID 进行确认。

## Skill 管理

当前扫描以下来源：

| 客户端 | 范围 | 默认位置 |
| --- | --- | --- |
| Codex | 当前项目 | `.codex/skills/` |
| Codex | 用户全局 | `~/.codex/skills/` |
| Codex | 系统内置 | `~/.codex/skills/.system/` |
| Claude Code | 当前项目 | `.claude/skills/` |
| Claude Code | 用户全局 | `~/.claude/skills/` |

支持两种常见格式：

```text
some-skill/SKILL.md
some-skill.skill.md
```

### 查看与定位

Skill 页面可以：

- 按名称、描述、路径、客户端和格式搜索
- 按 Codex/Claude、项目/全局/系统来源筛选
- 查看 Skill 的 frontmatter、版本、文件大小和修改时间
- 直接查看完整 `SKILL.md` 原文
- 标记同名 Skill 的多个来源，帮助判断实际加载范围
- 按项目路径层级区分父项目继承与子项目专用 Skill

Codex 与 Claude Code 的目录不会被假定为自动同步。管理台保留每个真实来源，不会把同名 Skill 静默合并。

### 删除 Skill

项目级和用户全局 Skill 可以在详情面板中删除：

- `some-skill/SKILL.md`：删除整个 `some-skill/` 目录
- `some-skill.skill.md`：只删除这个文件

删除前必须确认。服务端会再次确认目标来自当前扫描结果、位于声明的 Skill 根目录内，并拒绝删除 Skill 根目录本身。

`~/.codex/skills/.system/` 中的 Codex 系统 Skill 始终只读，界面不会提供删除按钮，服务端也会拒绝请求。

## GitHub 项目管理方案

GitHub 能力不会直接要求用户粘贴 Token。优先复用本机 `gh auth` 登录态，让认证继续由 GitHub CLI 和系统凭据存储负责。

计划按四个阶段实现：

1. 仓库面板：选择本地 Git 仓库，查看 remote、分支、工作区状态和默认分支。
2. 协作面板：读取与创建 Issue，查看 Pull Request、Review 和 Actions 运行状态。
3. Projects v2：读取项目、字段、状态和迭代，支持卡片移动与字段更新。
4. 上下文关联：把 Session ID 与仓库、Issue、分支和 PR 显式关联，从任务卡一键生成正确的恢复命令。

写操作会显示目标 owner/repo、具体动作和影响范围，再由用户点击触发。详细接口、数据模型和阶段验收见 [GitHub 项目管理方案](docs/github-project-management.md)。

## 扩展模块

管理台的首页是不同功能的入口，模块之间不共享业务数据。小说和未来的游戏、知识库或发布工具都可以拥有自己的路由、文件扫描器、上下文面板和操作集合。

目前仓库保留两个已验证扩展：

- CC Switch：读取本机配置数据库，分类展示 Claude、Codex、Gemini 等 Profile，获取模型列表并发送真实测试请求。
- 小说工作台：扫描符合约定的 Markdown 目录，展示正文、大纲、设定、追踪、发布信息，并允许绑定 Codex Session。

公开仓库不包含个人小说稿件、API Key、CC Switch 数据库或 Codex Session 内容。

## 本地运行

要求：

- Node.js 20 或更高版本
- npm
- Codex CLI，可选但 Session 管理需要本机已有 Codex 数据
- GitHub CLI，可选，供后续 GitHub 项目管理使用

```bash
git clone https://github.com/zhangkiyd/workspace-ZK.git
cd workspace-ZK
npm install
npm run dev
```

打开：

```text
http://127.0.0.1:5173/
```

生产构建检查：

```bash
npm run build
```

运行全部测试：

```bash
node --test scripts/*.test.mjs
```

## 本地 API

主要端点：

```text
GET|POST /api/codex/sessions
POST     /api/codex/sessions/rename
POST     /api/codex/sessions/delete
GET|POST /api/skills/scan
POST     /api/skills/read
POST     /api/skills/delete
POST     /api/cswitch/probe
POST     /api/cswitch/models
POST     /api/cswitch/test
POST     /api/story/scan
POST     /api/story/codex/bind
```

这些端点属于 Vite 开发服务器插件，不是面向公网部署的后端 API。不要把开发服务器改为监听公网地址，也不要通过反向代理暴露它。

## 目录结构

```text
workspace-ZK/
├── src/                  # React 管理台
├── scripts/              # Session/Skill 文件操作与测试
├── docs/                 # 设计和 GitHub 管理路线图
├── vite.config.ts        # 本地 API 与文件扫描器
├── package.json
└── README.md
```

## 安全边界

- 本地服务只监听 `127.0.0.1`。
- 不在仓库中保存 API Key、GitHub Token 或 Session 原文。
- CC Switch 测试页面按用户要求可以显示完整密钥，因此只适合可信本机环境。
- Session 与 Skill 删除都是实际文件删除，不提供云端回收站。
- 个人稿件、`.local/`、`.active-book` 和本地 Skill 安装目录已加入 `.gitignore`。

## License

[MIT](LICENSE)
