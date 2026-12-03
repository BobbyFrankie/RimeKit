# RimeKit · Windows 移植版（小狼毫 / Weasel）

把 [BobbyFrankie/RimeKit](https://github.com/BobbyFrankie/RimeKit) 那套 Rime 输入法可视化面板搬到 Windows，
后端仍然是零依赖 Node（`app/server.js` + `app/lib/*`），前端页面**一行没重写**，只改了平台适配层。

## 怎么用

1. 双击 **`启动.cmd`**（会自动找 node、起服务、开浏览器）
2. 浏览器里就是 `http://127.0.0.1:18080`：皮肤预览网格、4 种布局、方案/词库/语法模型管理
3. 关掉面板：顶栏「关闭服务」，或双击 `关闭.cmd`

> 需要 Node.js 20+。`启动.cmd` 实际调用 `start.ps1`，会依次找：`runtime\node.exe`（本包已内置 v22.20.0，离线可用）→ `%ProgramFiles%\nodejs\node.exe` → PATH 里的 node。
> 都没找到时会提示用 `winget install OpenJS.NodeJS.LTS` 安装。
> 若 PowerShell 执行策略被限制，`启动.cmd` 已带 `-ExecutionPolicy Bypass`，无需改系统设置。

## 这一版改了什么（对照上游 rimeKit 版）

| 位置 | rimeKit（上游） | Windows（本版） |
| --- | --- | --- |
| 用户目录 | `~/Library/Rime` | 注册表 `HKCU\Software\Rime\Weasel\RimeUserDir`，回退 `%APPDATA%\Rime`（你这台是 `D:\Program Files (x86)\Rime\UserData`） |
| 外观文件 | `squirrel.yaml` / `squirrel.custom.yaml` | `weasel.yaml` / `weasel.custom.yaml` |
| 前端本体 | `/Library/Input Methods/Squirrel.app` | 自动扫 `C:\Program Files\Rime\weasel-<ver>\WeaselServer.exe` |
| 重新部署 | `Squirrel --reload` | `WeaselDeployer.exe /deploy` |
| 布局字段 | `candidate_list_layout` + `text_orientation` | `style/horizontal` + `style/vertical_text`（4 种布局做等价映射） |
| 配色字节序 | 只有 `abgr` | 认 `color_format`：`abgr`（默认）/ `argb` / `rgba`，否则整片错色 |
| patch 键写法 | `style/color_scheme: x` | 兼容 Weasel 生成的 `"style/color_scheme": x` 带引号写法，不会重复追加 |
| 解压 | 系统 `unzip` | Weasel 自带 `7z.exe`（参数不同，单独封装） |
| 出网 | 系统 `curl` | Weasel 自带 `curl.exe`，回退 `System32\curl.exe` |
| 停止输入法（备份用） | `ps` + `kill` | `WeaselServer.exe /quit` |
| 打开目录 | `open` | `explorer.exe` |
| 进程回收 | `kill(-pid)` | `taskkill /PID <n> /T /F` |
| 模块 | 含系统初始化 / 解隔离 / LibreTV | 这三个强依赖 rimeKit，已从清单下线；保留 **Rime 输入法** + **备份中心** + 自更新 |

顺带修了上游两个真 bug：`trailingYamlComment` / `findPatchLine` 被引用但从没定义（一写入外观就 `is not defined`），本版补齐并让新键追加在 `patch:` 块末尾、缩进与已有键对齐。

## 词库（本版新增，上游没有）

「词库」卡片：`更新词库` + `⟳ 检查词库更新`。

- **判定方式**：拉 GitHub 的文件清单（`git/trees/main?recursive=1`，带每文件字节数），逐个和本地 `cn_dicts/` `en_dicts/` `*.dict.yaml` 比**大小**；大小不一致或缺文件才算「有更新」。只看 `rime_ice.dict.yaml` 的 version 日期会漏——上游经常往 `cn_dicts/*.dict.yaml` 里加词却不改 version。
- **更新方式**：逐文件从 jsDelivr CDN 下载（raw 兜底），**全部下完才动本地**，每个文件按上游清单校验字节数，绝不落半截文件——半截词典会让部署直接失败。
- **只碰词典**：`*.dict.yaml`、`cn_dicts/`、`en_dicts/`。方案文件、`*.custom.yaml`、用户词库 `*.userdb` 一概不动。
- **先备份**：被覆盖的旧词典先拷到 `%USERPROFILE%\.rimekit\cache\backup\dict-<时间戳>\`，路径在日志里。
- **为什么不用整包 zip**：`codeload` 实测只有 ~20KB/s，40MB 要十几分钟；jsDelivr 约 700KB/s，1~2 分钟搞定。
- **版本号 ≠ 下载时间**：卡片上的 `2026-01-26` 是上游写在 `rime_ice.dict.yaml` 头部的 `version:` 字段，上游加词通常不改它，所以更新完数字可能一动不动。真正的时间看后面那半句 `同步于 2026/12/01 16:36`（本地写入时间）；是否最新只看逐文件字节比对。
- **GitHub 限流**：未登录的 `api.github.com` 每小时只有 60 次额度，检查太频繁会报「GitHub 接口限流」。这只是查不到上游信息，本地词库、皮肤、方案都不受影响，等十几分钟再点「检查」即可（成功结果服务端缓存 15 分钟，重复进页面不再重复消耗额度）。

> 实测：本机 11 个词典文件（46.7MB）约 80 秒同步完成，`build/rime_ice.table.bin` 重新编译成功，词条比原来多了约 1200 条，部署无报错。

## 自定义外观（本版新增，上游没有）

「外观 · 自定义（基于 xxx）」这张卡片可以直接改：

- **13 个颜色**：候选窗背景、边框、拼音、拼音高亮、候选文字、选中候选字、高亮底、选中候选底、注释/页码、选中注释、编号、候选编号、选中编号（取色器 + HEX 显示）
- **背景不透明度** 0–100%
- **字体**：候选字体 / 编号字体 / 注释字体（写 `style/font_face`、`style/label_font_face`、`style/comment_font_face`）。输入框带下拉，列的是**本机已安装字体**（从注册表枚举，中英文名都收，字重变体已合并）；也能手输，想保留 emoji 兜底可以写 `Microsoft YaHei, Segoe UI Emoji` 这种逗号链。
- **正文字号 / 编号字号 / 圆角 / 边框宽度**

改完点「应用自定义外观」→ 弹 diff 确认 → 写入 `weasel.custom.yaml` → 自动 `WeaselDeployer /deploy`。

实现方式：不覆写任何内置皮肤，而是在 `patch:` 里新建一款 `rimekit_custom`（名「自定义 · RimeKit」）并设成当前配色，`color_format` 固定声明为 `abgr`。所以想回退，直接在皮肤网格里点原来那款再点「应用外观」即可；`rimekit_custom` 会留在列表里当一份可再编辑的副本。

表单初值来自「基准皮肤」的现成配色（默认取当前皮肤），参数另存一份在 `%USERPROFILE%\.rimekit\cache\custom-appearance.json`，下次打开还是你上次调的样子。

## 目录

```
RimeKit-Windows/
├─ 启动.cmd / 关闭.cmd            双击用（内部调 start.ps1）
├─ start.ps1                       启动器（自动找 node + 开浏览器）
├─ app/                            后端 + 前端（原样结构）
│  ├─ server.js                    HTTP 服务（端口 18080，占用自动顺延）
│  ├─ lib/paths.js                 ★ 平台路径层（Windows 主要改动集中在这）
│  ├─ lib/rime.js                  ★ Rime 业务（外观/方案/词库/语法模型）
│  └─ web/                         卡片式单页 UI（与 rimeKit 版同一份）
└─ README-Windows.md
```

## 常用路径

- 数据/日志：`C:\Users\<你>\.rimekit\`（`logs\` 里每次任务的完整日志）
- Rime 用户目录：`D:\Program Files (x86)\Rime\UserData`
- 小狼毫程序：`D:\Program Files (x86)\Rime`

## 已知边界

- 只覆盖 Weasel 支持的样式字段：`preset_color_schemes` 全字段、`horizontal`、`vertical_text`、`font_point`、`corner_radius`、`border_width` 等；Squirrel 独有的 `inline_preedit` 之类在 Windows 上仍会读，但写回不影响 Weasel。
- 「自更新」走 git，本目录不是 git 仓库，会显示未托管，可忽略；「检查雾凇版本」也要 git，没装会直接提示（`winget install Git.Git`），不影响皮肤预览和方案安装。
- 「备份中心」走 WebDAV，跨平台可用；恢复前会用 `WeaselServer.exe /quit` 关掉输入法，恢复后手动重新部署。
