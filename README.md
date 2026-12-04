# 删除会话

会话原本只能归档，而归档并不删除数据。这个插件在会话行的「…」菜单里加一个红色 **删除会话…**：确认后删除该会话的日志目录和投影缓存，图片附件、工作目录和其他会话都不受影响。正在打开的会话会在下次启动应用时自动清除，不需要手动删文件。

删除不可恢复。

## 使用提醒

> **先说清楚：DSH 更新后历史对话消失，不是这个插件造成的。**
> 桌面版如果没把数据目录固定到独立位置，更新或重装时可能连数据一起被替换。解决办法是显式设置数据目录：
>
> - Windows：`Win + R` 输入 `sysdm.cpl` → 高级 → 环境变量 → 用户变量里新建 `DSH_HOME`，值填独立目录（例如 `D:\DSH-data`）；
>   或者在 PowerShell 里执行：
>   ```powershell
>   [Environment]::SetEnvironmentVariable('DSH_HOME', 'D:\DSH-data', 'User')
>   ```
> - 把原数据目录里的 `sessions`、`attachments`、`storages`、`profiles` 等复制到新目录，再重启 DSH。
> - 之后升级/重装 DSH 不会动这个目录；升级前仍建议整目录备份。

- 删除不可恢复，也不进回收站；重要会话请先在数据目录里备份。
- 删除位置由 DSH 的持久化服务实时解析（`sessionPersistence.stat/list`），**不依赖固定的 data 目录**，自定义持久化 `root` 也能正确定位；只有在服务不可用时才回退扫描 `<DSH_HOME>/sessions`。
- 升级、卸载或重装 DSH 前，先复制整个数据目录（至少 `sessions`）。
- 正在打开的会话会在下次启动应用时删除，期间先写进 `<DSH_HOME>/session-delete-pending.json`。

## 会删什么

| 内容 | 位置 |
| --- | --- |
| 会话日志目录 | 由持久化服务报告的实际位置，通常形如 `<数据目录>/sessions/<项目目录>/<会话 id>/` |
| 投影缓存 | `<DSH_HOME>/storages/session_projcache/sessions/<会话 id>.json` |

日志目录从 `ctx.sessionPersistence` 的 `stat`/`list` 结果里取 `location.path` 推导，因此改了持久化 `root` 也能删对位置；只有该服务不可用时才回退到默认布局扫描。

## 顺带清理孤儿缓存

确认框底部有一个可选勾选项：

> 同时清理其他已删除会话遗留的缓存（不影响现有会话）

勾选后，删除本会话的同时扫描 `session_projcache` 目录，删掉那些已经找不到对应会话的 `.json`；现有会话和仍打开的会话的缓存会保留。

`<DSH_HOME>` 取环境变量 `DSH_HOME`，未设置时回退到用户目录下的 `.dsh`。

## 不会删什么

- 会话引用过的图片、附件（按内容寻址，可能与其他会话共用）；
- 会话的工作目录及其中任何文件；
- 其他会话的数据。

## 正在打开的会话

DSH 没有「关闭会话」的操作。遇到仍在内存里的会话，插件先把 id 记进 `<DSH_HOME>/session-delete-pending.json`，在下次启动应用时、任何会话被加载之前自动清除。

## 安装

- **本地目录**：插件 → 添加插件，选择本目录；
- **profile 依赖**：在 profile 的 `package.json` 里加 `"@local/dsh-session-delete": "github:<你的用户名>/dsh-session-delete"`，并把 `@local/dsh-session-delete` 加进 `dsh.profile.bundles`。

## 兼容

面向 DSH `0.2.2-rc.5` 的 Web / Desktop 客户端，依赖 JSONL 持久化后端的目录布局。

## English

DSH only archives sessions, which keeps their data on disk. This plugin adds **Delete session…** to the session menu: confirming removes that session's log directory and projection cache, while attachments, the working directory, and other sessions stay untouched. A session that is still open is cleaned up on the next app start, with no manual data cleanup.

Deletion cannot be undone. Built for the DSH `0.2.2-rc.5` Web / Desktop client and the JSONL persistence layout.

## License

MIT
