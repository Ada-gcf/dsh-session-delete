# 删除会话

会话原本只能归档，而归档并不删除数据。这个插件在会话行的「…」菜单里加一个红色 **删除会话…**：确认后删除该会话的日志目录和投影缓存，图片附件、工作目录和其他会话都不受影响。正在打开的会话会在下次启动应用时自动清除，不需要手动删文件。

删除不可恢复。

## 使用提醒

> **DSH 更新后历史对话消失，不是这个插件造成的。** 桌面版如果没把数据目录固定到独立位置，更新或重装时可能连数据一起被替换。把 `DSH_HOME` 设到独立目录（例如 `D:\DSH-data`），把原目录里的 `sessions`、`attachments`、`storages`、`profiles` 复制过去，再重启 DSH；之后升级就不会动这些数据。

- 删除不可恢复，也不进回收站；重要会话请先备份。
- 删除位置由 DSH 的持久化服务实时解析（`sessionPersistence.stat/list` 的 `location.path`），**不依赖固定的 data 目录**，自定义持久化 `root` 也能正确定位；服务不可用时才回退扫描 `<DSH_HOME>/sessions`。
- 升级、卸载或重装 DSH 前，先复制整个数据目录（至少 `sessions`）。
- 正在打开的会话会在下次启动应用时删除，期间先写进 `<DSH_HOME>/session-delete-pending.json`。

## 删除范围

- 会话日志目录：由持久化服务报告的实际位置，通常形如 `<数据目录>/sessions/<项目目录>/<会话 id>/`；服务不可用时回退到该默认布局。
- 投影缓存：`<DSH_HOME>/storages/session_projcache/sessions/<会话 id>.json`

不会删除：会话引用过的图片和附件、会话的工作目录及其中文件、其他会话的数据。

## 顺带清理孤儿缓存

确认框底部有一个可选勾选项「同时清理其他已删除会话遗留的缓存（不影响现有会话）」。勾选后会扫描 `session_projcache` 目录，删掉找不到对应会话的 `.json`；现有会话和仍打开的会话的缓存会保留。不勾选则只删当前会话自己的缓存。

## 正在打开的会话

DSH 没有「关闭会话」的操作，打开过的会话会留在宿主内存里并持有日志文件。这时插件把会话 id 记进 `<DSH_HOME>/session-delete-pending.json`，在下次启动应用时、任何会话被加载之前自动清除。

## 安全设计

- 删除前弹出确认框并显示会话名；
- 不可恢复，也不进回收站；
- 请求走插件自己的已认证通道，只有本机已登录的页面能调用；
- 文件被系统占用时排队处理，不做强制删除。

## Delete session (English)

DSH only archives sessions, which keeps their data on disk. This plugin adds **Delete session…** to the session menu: confirming removes that session's log directory and projection cache, while attachments, the working directory, and other sessions stay untouched. A session that is still open is cleaned up on the next app start, with no manual data cleanup.

Deletion cannot be undone.

## 兼容性

面向 DSH `0.2.2-rc.5` 的 Web / Desktop 客户端。日志位置通过持久化服务的 `sessionPersistence.stat/list` 返回的 `location` 解析；不提供 `location` 的后端会退回默认 JSONL 目录布局扫描。
