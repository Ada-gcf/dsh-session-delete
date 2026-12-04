# 删除会话

DSH 原本只能归档会话，归档并不删除数据。这个插件在会话行的「…」菜单（右键同样生效）里加一个红色 **删除会话…**：确认后删除该会话的日志目录和投影缓存。图片附件、工作目录和其他会话都不受影响。

删除不可恢复。

## 会删什么

| 内容 | 位置 |
| --- | --- |
| 会话日志目录 | 由 DSH 持久化服务报告的实际位置，通常为 `<数据目录>/sessions/<项目目录>/<会话 id>/` |
| 投影缓存 | `<DSH_HOME>/storages/session_projcache/sessions/<会话 id>.json` |

日志位置通过 `ctx.sessionPersistence` 的 `stat`/`list` 返回的 `location.path` 推导，所以改过持久化 `root` 也能删对；该服务不可用时才回退到默认布局扫描。

## 顺带清理残留缓存

确认框底部有个可选勾选项「同时清理其他已删除会话遗留的缓存（不影响现有会话）」。勾选后会删掉 `session_projcache` 里找不到对应会话的 `.json`；现有会话和正在运行的会话的缓存会保留。不勾只删当前会话自己的缓存。

## 不会删什么

- 会话引用过的图片、附件（按内容寻址，可能与其他会话共用）；
- 会话的工作目录及其中文件；
- 其他会话的数据。

## 正在打开的会话

DSH 没有「关闭会话」的操作，打开过的会话会留在宿主内存里并持有日志文件。这时插件先把会话 id 记进 `<DSH_HOME>/session-delete-pending.json`，在下次启动应用时、任何会话被加载之前自动清除。

## 给别人用之前

- 需要 DSH `0.2.2-rc.5` 左右的 Web / Desktop 和标准 profile；装完刷新或重启，菜单才出现。
- 删除不可恢复：会话日志和它的缓存一起删，不进回收站。
- 正开着的会话不会立刻删，排队到下次启动才清。
- 「清理残留缓存」只删找不到对应会话的缓存，现有会话不受影响。
- 日志位置运行时自动定位（自定义持久化 `root` 也支持）；缓存仍按 `DSH_HOME` 找。
- DSH 升级/重装丢历史跟插件无关：把 `DSH_HOME` 设到独立目录，升级前备份。
- 插件有宿主权限、能删文件，只从可信来源安装。

## 安装

**从本地目录**：插件 → 添加插件，选择本目录。

**从 GitHub**：在 **插件 → 添加插件** 里粘贴仓库地址：

```
https://github.com/Ada-gcf/dsh-session-delete
```

或在 profile 的 `package.json` 添加 `"@local/dsh-session-delete": "github:Ada-gcf/dsh-session-delete"`，并把 `@local/dsh-session-delete` 加进 `dsh.profile.bundles`。

**在「发现」里浏览安装**：插件 → 发现 → 添加索引来源，填：

```
https://raw.githubusercontent.com/Ada-gcf/dsh-session-delete/master/market/index.json
```

> 仓库必须是 Public，别人才能直接装。索引里的版本固定到某个 commit，代码更新后需要同步更新 `market/index.json`。

## 实现说明

- 菜单项：客户端插件用 `ctx.contextMenus` 注册到 `session` 目标；确认框挂在 `shell.overlay` 槽位。
- 删除请求：浏览器调用 `/api/plugin-session-delete` 这个插件自己的已认证路由，由宿主执行删除，不经过会话控制器。
- 定位数据：`ctx.sessionPersistence.stat(id)` / `list()` 返回的 `location.path` 就是日志真实位置，删它所在的会话目录；服务不可用时才回退 `<DSH_HOME>/sessions` 扫描。
- 打开中的会话：宿主仍持有文件，先写 `<DSH_HOME>/session-delete-pending.json`，下次启动时在会话加载前清扫。
- 孤儿缓存：勾选后用 `persistence.list()` + 运行中会话做白名单，只删 `session_projcache` 里找不到会话的 `.json`。
- 不碰 `attachments/`、会话工作目录和其他会话的数据。

## 兼容

面向 DSH `0.2.2-rc.5` 的 Web / Desktop。日志位置通过持久化服务的 `location` 解析；不提供 `location` 的后端回退到默认 JSONL 布局扫描。

## English

DSH only archives sessions, which keeps their data on disk. This plugin adds **Delete session…** to the session menu: confirming removes that session's log directory and projection cache, while attachments, the working directory, and other sessions stay untouched. An optional checkbox also removes leftover caches of already-deleted sessions. A session that is still open is cleaned up on the next app start. Deletion cannot be undone.

Requires DSH `0.2.2-rc.5` Web / Desktop. If DSH is updated or reinstalled and its data directory lives inside the app install folder, history can be lost — that is DSH behavior, not this plugin; pin `DSH_HOME` to a stable folder and back it up.

## License

MIT
