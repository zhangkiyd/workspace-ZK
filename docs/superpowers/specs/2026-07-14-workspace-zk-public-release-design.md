# workspace-ZK 公开发布设计

## 目标

将当前本地管理台整理为公开 GitHub 项目 `workspace-ZK`。项目主线是本机 Codex Session 与 Codex/Claude Skill 管理；GitHub 项目管理作为下一阶段能力；小说工作台、CC Switch 同步等仅作为可扩展模块展示。

## 方案选择

考虑过三种发布方式：

1. 原样私有备份：最省事，但无法形成可复用的公开项目。
2. 公开产品代码并脱敏：保留真实管理能力，排除个人稿件、绝对路径和运行数据。
3. 拆成核心库与演示应用两个仓库：边界最清晰，但当前规模下维护成本过高。

采用方案 2。用户已明确确认公开发布，并要求小说能力只作为扩展示例。

## 公开边界

公开内容包括 React/Vite 应用、Session 与 Skill 管理脚本、自动化测试、通用配置、README 和架构文档。

不公开内容包括：

- `书稿/` 下的个人小说正文、设定和追踪文件
- `.active-book` 与 `.local/` 本地状态
- `.agents/`、第三方 story skills 的重复安装目录和备份
- 带个人绝对路径的一次性生成或启动脚本
- API Key、Token、CC Switch 数据库和 Codex Session 原文

## 已有能力

Session 管理读取 `~/.codex/session_index.jsonl` 与 `~/.codex/sessions/**/*.jsonl`，展示 ID、标题、工作路径和更新时间；支持搜索、路径筛选、重命名、单个/批量删除、复制 `/resume` 与 `codex resume` 命令，并可将会话绑定到扩展模块工作区。

Skill 管理扫描项目级和全局 Codex/Claude Skill 目录，解析 frontmatter、展示原文、标记同名重复来源。本次补齐删除能力：只允许删除扫描到的项目或用户 Skill；系统内置 Codex Skill 始终只读。

## GitHub 项目管理方案

第一阶段通过本机 `gh` CLI 复用已有登录态，读取仓库、Issue、Pull Request 和 Actions 状态，不在浏览器 LocalStorage 保存 GitHub Token。第二阶段接入 GitHub Projects v2，管理字段、状态与迭代。第三阶段建立 Session、Issue、分支和 PR 的显式关联，让本地工作上下文能回到对应协作条目。

GitHub 写操作必须展示目标仓库和实际动作，并由用户明确触发。后台自动同步仅缓存公开元数据和 ID，不缓存凭据。

## 验收

- Git 历史中不包含个人稿件、个人绝对路径、Token 或本地运行数据。
- README 准确区分已实现能力与计划能力。
- Skill 删除测试覆盖项目 Skill、单文件 Skill、系统 Skill 保护和路径越界。
- 所有 Node 测试与 `npm run build` 通过。
- GitHub 公开仓库名为 `workspace-ZK`，默认分支为 `main`。
