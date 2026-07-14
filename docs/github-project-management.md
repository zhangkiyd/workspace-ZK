# GitHub 项目管理方案

## 定位

GitHub 模块负责把“代码托管上的任务状态”和“本机 Codex 工作上下文”接起来。它不是另一个 Git 客户端，也不负责替代 GitHub 网页中的全部设置。

最有价值的闭环是：

```text
仓库 / Issue / PR
        ↓ 关联
本地分支 + 工作路径 + Codex Session ID
        ↓ 恢复
继续同一个任务上下文
```

## 认证策略

首选 `gh` CLI：

```bash
gh auth status
gh api ...
```

管理台只调用本机 `gh`，不读取、不显示也不缓存它的 Token。未登录时只展示诊断和 `gh auth login` 指引。

GitHub App 适合未来多人部署版本，但会引入回调服务、权限安装和凭据生命周期，不作为本地 MVP 的前提。

## 阶段一：本地仓库面板

目标：从当前工作区可靠识别 GitHub 仓库。

读取信息：

- 仓库根目录、remote 与 owner/repo
- 当前分支、默认分支和上游分支
- ahead/behind、未提交文件与冲突状态
- 最近提交和关联 PR
- `gh auth status` 与当前 GitHub 账号

这一阶段不写远程状态。仓库不存在或 remote 不是 GitHub 时，给出可执行的诊断，不自动创建仓库。

## 阶段二：Issue、PR 与 Actions

目标：在工作台中完成高频协作查看和明确的用户触发操作。

Issue：

- 列表、搜索、标签和负责人筛选
- 查看正文、评论、关联 PR
- 创建 Issue、修改状态和字段

Pull Request：

- 查看状态、Review、检查项和冲突
- 打开对应分支或复制 checkout 命令
- 展示 CI 失败摘要和日志链接

Actions：

- 查看最近 Workflow Runs
- 区分排队、运行中、成功、失败和取消
- 用户确认后重新运行失败 Job

## 阶段三：GitHub Projects v2

通过 GraphQL API 管理 Project v2。首次连接时读取字段定义，不能假定所有项目都叫 `Status`、`Iteration` 或使用固定选项。

本地归一化模型：

```ts
type GitHubProjectItem = {
  id: string
  projectId: string
  contentType: "issue" | "pull_request" | "draft"
  contentId?: string
  repository?: string
  title: string
  url?: string
  fields: Record<string, string | number | boolean | null>
}
```

写入流程：

1. 用户选择项目和条目。
2. 界面展示字段旧值、新值和目标 owner/repo。
3. 用户确认。
4. 调用 `gh api graphql` 更新。
5. 重新读取目标条目，确认远程结果。

## 阶段四：Session 关联

增加本地关联记录：

```ts
type WorkContextBinding = {
  repository: string
  issueNumber?: number
  pullRequestNumber?: number
  branch?: string
  cwd: string
  sessionId: string
  threadName: string
  updatedAt: string
}
```

记录保存在 `.local/github-bindings.json`，默认不提交 Git。一个 Issue 可以保留多个历史 Session，但只能标记一个当前 Session。

用户可以从 Issue 或 PR 页面执行：

- 绑定当前 Session ID
- 从符合仓库路径的 Session 中选择
- 复制 `/resume <id>`
- 复制 `codex resume --all -C '<cwd>' '<id>'`
- 打开 Terminal 并恢复上下文

## API 边界

建议新增独立模块，不继续扩大 `vite.config.ts`：

```text
server/github/auth.ts
server/github/repository.ts
server/github/issues.ts
server/github/pulls.ts
server/github/actions.ts
server/github/projects.ts
server/github/bindings.ts
```

对应本地端点：

```text
GET  /api/github/auth
POST /api/github/repository/inspect
POST /api/github/issues/list
POST /api/github/issues/create
POST /api/github/pulls/list
POST /api/github/actions/list
POST /api/github/projects/read
POST /api/github/projects/update-item
POST /api/github/bindings/upsert
```

所有路径参数先解析到允许的工作区根目录；所有 owner/repo 参数使用 GitHub 返回值或严格格式校验；所有写操作禁止由页面加载、轮询或 hover 自动触发。

## 缓存与刷新

- 仓库状态：按需读取，不长期缓存。
- Issue/PR/Actions：短时内存缓存，手动刷新优先。
- Projects 字段定义：按 project ID 缓存，写入后失效。
- Session 绑定：本地持久化，GitHub 不保存 Session ID，除非未来用户主动选择同步到 Issue 评论或自定义字段。

## 错误分类

GitHub 页面需要区分：

- `gh` 未安装
- 未登录或登录过期
- Token 权限不足
- owner/repo 不存在或无访问权限
- GraphQL 字段或 Project ID 失效
- API 限流
- 网络/代理问题
- Git 工作区没有 remote、分支或上游
- 本地写操作成功但远程复查不一致

每个错误应显示实际执行目标、退出码或 HTTP/GraphQL 错误摘要，但不显示认证 Token。

## MVP 验收

第一版 GitHub 模块完成的标准：

- 能从任意已选择的本地路径识别 GitHub remote。
- 能读取当前账号、Issue、PR 和 Actions，且未登录时有明确诊断。
- 能把 Session ID 绑定到仓库/Issue，并生成正确恢复命令。
- 所有远程写操作都有目标预览、人工确认和写后复查。
- 测试使用临时 Git 仓库与可注入的 `gh` 执行器，不依赖开发者真实账号。
