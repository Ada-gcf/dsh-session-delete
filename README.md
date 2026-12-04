# 删除会话

会话原本只能归档，而归档并不删除数据。这个插件在会话行的「…」菜单里加一个红色 **删除会话…**：确认后删除该会话的日志目录和投影缓存，图片附件、工作目录和其他会话都不受影响。正在打开的会话会在下次启动应用时自动清除，不需要手动删文件。

删除不可恢复。

## 使用提醒

- 删除不可恢复，也不进回收站；重要会话请先在 `<DSH_HOME>/sessions` 里备份。
- 插件按 `DSH_HOME` 定位数据。如果你的数据目录位于应用安装目录内，升级或重装 DSH 时可能被一并清空——建议把 `DSH_HOME` 指向独立目录（例如 `D:\DSH-data`）。
- **升级、卸载或重装 DSH 前，先复制整个数据目录**（`<DSH_HOME>`，至少 `sessions`）。如果以前更新完历史对话就没了，说明数据目录被放在应用安装目录里，不是这个插件造成的。
- 正在打开的会话会在下次启动应用时删除，期间先写进 `<DSH_HOME>/session-delete-pending.json`。

## 会删什么

| 内容 | 位置 |
| --- | --- |
| 会话日志目录 | `<DSH_HOME>/sessions/<项目目录>/<会话 id>/` |
| 投影缓存 | `<DSH_HOME>/storages/session_projcache/sessions/<会话 id>.json` |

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
