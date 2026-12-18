# dsh-ui-customizer 验证记录（2026-10-23）

## 1. 离线单测

```
cd D:\ai-product\dsh-plugins\dsh-ui-customizer
node test/smoke.mjs        # dsh-ui-customizer smoke: ok (29 checks)
```

覆盖（29 项）：清单 / bundle patch 形状；Client 半在假 `window.__ModuleLoader__` 中求值后的注册
（bundle id、`inject: ['slots','locale','theme']`、main 面板 key、侧栏 order=30、
中英字典键集一致、插值占位符一致）；Host 半四条路由挂载；默认设置读取；字段钳制与
颜色校验（非法颜色回落、越界数字收口、控制字符清理、未知图片 id 清空）；真实 PNG
上传落盘（魔数校验、文件扩展名、settings.json 记录）；图片服务字节与 content-type；
未知图片 404；伪装 PNG / SVG 数据 URL 拒绝；选中图片持久化并可读回；删除图片同时清空
背景引用；非回环请求 403；health 路由；AI 标记成对且 ID 唯一。

## 2. 隔离 DSH 实例（真实浏览器）

用独立 `DSH_HOME`（`dsh-plugins/.verify-home-ui`）起临时 web profile，通过
`verify/mount-plugin.mjs` 挂载本插件：

```
$env:DSH_HOME='D:\ai-product\dsh-plugins\.verify-home-ui'
dsh web --port 49390 --no-open
```

Host 路由实测：

| 请求 | 结果 |
| --- | --- |
| `GET /api/dsh-ui-customizer/health` | 200，`ok:true`、`plugin:"dsh-ui-customizer"`、`enabled:true` |
| `GET /api/dsh-ui-customizer/settings` | 200，返回默认设置（`enabled:true`、`fit:"cover"`、`title.text:""`） |
| `POST /api/dsh-ui-customizer/images`（960×600 PNG，约 100 KB） | 200，图片落盘为 `bg-<id>.png`，返回 media URL |
| `POST /api/dsh-ui-customizer/settings`（选中该图，`panelOpacity:40`、`dim:25`、`blur:2`） | 200，设置持久化 |

浏览器（有头 Chrome，1440×900）逐项验证：

| 断言 | 结果 | 证据 |
| --- | --- | --- |
| 侧栏出现「界面定制」入口（order=30，位于自动化任务之后） | 通过 | `screenshots/light-main.png` |
| 面板 6 个区块齐全：主题预设 / 背景颜色 / 强调色 / 背景图片 / 页面标题 / 重置 | 通过 | `screenshots/light-panel.png` |
| 预设「海盐」立即生效：frame 背景 `rgb(230,240,250)`、侧栏 `rgb(231,240,250)`、强调色 `rgb(31,122,212)` | 通过 | 计算样式探针 + `light-main.png` |
| 自定义标题「鲸鱼工作台」写入 `document.title`，刷新后仍是「鲸鱼工作台」 | 通过 | 浏览器标题 / 刷新后标题 |
| 关闭「启用换肤」：`html[data-dsh-ui-customizer]="off"`、标题还原 `DeepSeek Harness`、frame 背景回到原生 `rgb(255,255,255)`、token 覆盖层被撤下 | 通过 | 计算样式探针 |
| 重新开启后恢复到自定义外观 | 通过 | `light-main.png` |
| 背景图铺满、遮罩与半透明面板生效（面板不透明度 40% 可透出图片） | 通过 | `light-main.png`、`light-panel.png` |
| 图片缩略图显示「使用中」徽标、可删除、可「移除背景图」 | 通过 | `light-panel.png` |
| 设置对话框在背景图之上仍保持可读（`[role="dialog"]` 使用近不透明底色） | 通过 | 深色主题实测 |
| 深色模式：底色 `#0f1a26`、文字自动转浅色、侧栏与面板各自正确 | 通过 | `dark-main.png`、`dark-panel.png` |
| 预设切换自动保存（海盐 ↔ 素墨 ↔ 海盐，状态保持「已保存」） | 通过 | `browser-report.md` 步骤 6–11 |
| 全程 console 错误 0、页面异常 0、失败请求 0、HTTP 4xx/5xx 0 | 通过 | `browser-report.md` |

> 说明：隔离实例里用一张程序生成的 960×600 渐变图片作为背景图；真实使用中用户上传
> 的图片会落在 `$DSH_HOME/dsh-ui-customizer/images/`。

## 3. 运行中桌面端

见本目录 `README.md` 的安装小节；挂载到 `~/.dsh/profiles/desktop` 后，`GET /api/dsh-ui-customizer/health`
应返回 `ok:true`，侧栏出现「界面定制」。桌面端由 profile 热重载加载，无需重启即可使用
（首次新增 bundle 时若未热加载，重启一次即可）。

## 4. 2026-10-23 16:13 修复复验（真实运行中的桌面端，插件 0.2.0）

用户反馈「背景图片和标题文字没有生效」。在真实桌面实例（`http://127.0.0.1:63592`，DSH 0.2.1-rc.2）
上复现后确认：设置其实已经保存并应用——`document.title` 已是自定义标题、背景图 URL 已挂到
`body::before`，但 ①默认「面板不透明度 62% + 遮罩 35%」让浅色照片几乎完全被盖住，看起来像没生效；
②桌面窗口是无边框的（`titleBarStyle: hidden`），标签页/窗口标题本身没有可见落点，用户看不到变化。

修复内容：

- 默认 `panelOpacity` 62 → **42**、`dim` 35 → **20**；新增 v1 → v2 设置自动迁移（只迁移仍是旧默认值的字段）。
- 「页面标题」改为同时投影到**窗口标题**和**左上角侧栏标题**（替换 `deepseek HARNESS` 字标），
  面板新增「替换左上角侧栏标题」开关与「窗口标题 / 侧栏标题」两行预览。
- 侧栏字标用 `[data-slot="sidebar.brand.name"]` 语义节点 + 注入 CSS `::after` 投影，并用
  MutationObserver 在侧栏重渲染后补写；关闭开关立即还原官方字标。

真实桌面端复验（浏览器通过本机会话 cookie 认证，1440×900）：

| 断言 | 结果 | 证据 |
| --- | --- | --- |
| 刷新后左上角显示自定义标题「徐德荣工作空间」，官方 `deepseek HARNESS` 字标被替换 | 通过 | `screenshots/real-desktop-panel-title.png` |
| `document.title` = 徐德荣工作空间；`html[data-dsh-ui-customizer="on"][data-dsh-ui-customizer-brand="on"]` 存在 | 通过 | `browser-report.md` 步骤 5 |
| 背景图可见（面板不透明度 40%、遮罩 20%），侧栏、输入框、主区域都能透出照片 | 通过 | `screenshots/real-desktop-panel-title.png` |
| 面板新增「替换左上角侧栏标题」开关与「窗口标题 / 侧栏标题」预览 | 通过 | 同上 |
| 关闭开关 → 官方 `deepseek HARNESS` 字标立即恢复；再开启 → 自定义标题恢复 | 通过 | 两次页面截图 + `data-dui-brand-text` 探针 |
| 关闭开关后 Host 落盘 `title.sidebar:false`，刷新页面仍保持官方字标；再开启后刷新恢复自定义标题 | 通过 | `GET /api/dsh-ui-customizer/settings` + 两次刷新截图 |
| 全程 console 错误 0、页面异常 0、失败请求 0、HTTP 4xx/5xx 0 | 通过 | `browser-report.md` |

> 说明：改动 index.js 后，运行中的桌面端经 profile 配置热重载重新实例化 Host 半；实测
> `GET /settings` 返回 `version:2` 且 `title.sidebar` 能落盘，说明新 Host 代码已生效，无需重启。
> 若其它机器上 profile 未热重载，重启一次 DSH 即可。


## 5. 2026-11-10 工作区排序复验（隔离实例，插件 0.3.0）

新增「工作区排序」后，用独立 `DSH_HOME`（`dsh-plugins/.verify-home-ws`）+ 隔离 web profile（端口 49395）复验。
数据准备：把真实 `storages/workspace.json` 收敛成两份工作区（`集中支付` 较早、`dsh插件` 较新），各复制一条真实会话日志；
种子顺序故意写成 `[集中支付, dsh插件]`，并通过 `settings.json` 先关闭 `workspaces.sortByRecent`。

| 断言 | 结果 | 证据 |
| --- | --- | --- |
| `sortByRecent:false` 启动：侧栏顺序保持种子顺序 `集中支付 → dsh插件`（不自动排序） | 通过 | 启动截图 + DOM 读取 `before=["集中支付","dsh插件"]` |
| 面板「工作区排序」卡片显示开关、说明与关闭后的行为提示 | 通过 | `screenshots/workspace-order-panel.png` |
| 打开开关后约 0.6 s：侧栏变为 `dsh插件 → 集中支付`（最近任务的工作区在最上面） | 通过 | DOM 读取 `after=["dsh插件","集中支付"]` |
| 排序写入 Host 持久顺序：`storages/workspace.json` 的 `global.workspaceIds` 变为 `[dsh插件, 集中支付]` | 通过 | 读取 workspace.json |
| 开关值落盘：`settings.json` 的 `workspaces.sortByRecent = true` | 通过 | 读取 settings.json |
| 刷新页面后顺序保持 `dsh插件 → 集中支付`（不需要重新排序） | 通过 | `screenshots/workspace-order-sidebar.png` + `reload-order=["dsh插件","集中支付"]` |
| 打开另一个工作区（产生新会话活动）后顺序按活动时间重算，不会退回旧顺序 | 通过 | 点击 `集中支付` 后 DOM 顺序仍为 `[dsh插件, 集中支付]`（该组最新任务仍是较早的 19 小时前会话） |
| 全程 console 错误 0、页面异常 0、失败请求 0、HTTP 4xx/5xx 0 | 通过 | 各步骤诊断输出 |

> 说明：隔离实例没有可用模型凭据，无法真的发起新回合；「活动时间变新 → 工作区上浮」的判定由离线单测
> （`test/smoke.mjs` 的 `desiredWorkspaceOrder` / `workspaceMoveSequence` 用例）覆盖，端到端只验证
> 「真实 workspace 顺序被写入并在刷新后保持」。

## 6. 2026-11-11 页签栏复验（运行中的真实桌面端，插件 0.4.0）

在用户当前运行中的 DSH Web（`http://127.0.0.1:60899`，1440×900）热加载新的 `client.js` 后逐项验证。
Host 半的 `tabs.enabled` 字段要等下次 profile 重载 / 重启才会生效；在此之前页签开关由浏览器的
`dsh-ui-customizer:tabbar-enabled` 兜底，因此本表在「Host 仍是旧版」的现场也是通过状态。

| 断言 | 结果 | 证据 |
| --- | --- | --- |
| 内容区顶部出现页签条（位于中栏内、主面板之上，不遮挡页头） | 通过 | `screenshots/tabs-strip.png`、`tabs-four-views.png` |
| 打开过的插件面板（我的插件 / 界面定制）各占一个页签，点页签可切回对应面板 | 通过 | `screenshots/tabs-panel-switch.png`、`tabs-four-views.png` |
| 从侧栏打开工作区里的会话后自动追加会话页签，标题取会话 `displayTitle` | 通过 | `screenshots/tabs-running-session.png` |
| 正在运行的会话页签带蓝色小圆点 | 通过 | `tabs-running-session.png`（运行中的「结转结余与往年支付更正方案」） |
| 关闭当前页签后切到相邻页签；关闭非当前页签不改变当前视图 | 通过 | 两次点击 × 后的截图对比 |
| 页签列表写入 `localStorage`，刷新页面后 3 个页签仍在且当前视图不变 | 通过 | 刷新前后截图与 `localStorage['dsh-ui-customizer:tabs']` 读取 |
| 面板「页签栏 → 显示页签栏」关闭后页签条立即隐藏，刷新后仍隐藏 | 通过 | `screenshots/tabs-disabled.png` + 刷新后截图 |
| 重新开启后页签条与已记录的页签一起恢复 | 通过 | `tabs-four-views.png` |
| 页签点击走 `ctx.layout.selectPanel` / `ctx.uiWorkspace.openSession`，不复制视图内容（同一时刻仍只渲染一个） | 通过 | 切换后主面板内容与侧栏选中态一致 |
| 全程本插件无 console 错误、页面异常、失败请求 | 通过 | 诊断输出；页面里另有旧的 `/api/changes.summary` 404 与 `conversation.chat.turnTail` slot 告警，与本插件无关且插件加载前已存在 |

> 说明：现场 Host 仍是 0.3.x 的旧实例，`GET /settings` 返回里还没有 `tabs` 字段；据此在 Client 端加了
> 浏览器兜底键，并让 Host 新版在下次重载后接管。`test/smoke.mjs` 的独立 Host 用例已验证新字段的
> 默认值与钳制。

## 7. 2026-11-11 自动清晰度保护复验（插件 0.5.0）

在隔离实例（`DSH_HOME` 指向工作区临时目录，端口 64323，DSH 0.2.2-rc.1）上挂载本插件后验证。
隔离实例没有账号与工作区，主栏在无会话时布局异常（主栏被推到视口右侧），这与插件无关；截图为便于观察，
临时注入了一条只作用于隔离实例的 `[class*="centerCol"] { position: fixed; left: 276px; right: 0; }` 布局修正，
未写入插件。测试背景图是脚本生成的近黑渐变（`clarity-test-dark.png`，明暗分位点接近 0），用来制造最不利的可读性场景。

| 断言 | 结果 | 证据 |
| --- | --- | --- |
| 面板新增「自动清晰度保护」卡片：开关、保护强度（标准 / 严格）、实时状态行 | 通过 | `screenshots/clarity-panel.png` |
| 设置近黑背景图后自动分析图片并提升面板不透明度：42% → 44%（标准 4.5:1） | 通过 | 状态行原文 + `data-dui-clarity="on"` |
| 切到严格（7:1）后不透明度进一步升到 62%，滑块仍显示用户值 42% | 通过 | 状态行原文 |
| 文字与标题获得同底色描边：`body` 为 `rgba(238,241,247,.9) 0 0 1px / 0 1px 2px`，标题多一层 `0 0 3px` | 通过 | `getComputedStyle` 读取 |
| 关闭开关后 `data-dui-clarity="off"`、`text-shadow: none`、状态行改为「已关闭；背景图可能影响…」 | 通过 | 重新开启后恢复 |
| 图片在面板下可见（面板不透明度 44%、遮罩 20%、图片 100%），标题与正文保持清晰 | 通过 | `screenshots/clarity-panel-top.png` |
| 重新加载页面后设置、图片、保护状态均保持 | 通过 | 刷新后状态仍为 42% → 44% |
| 全程本插件无 console 错误、页面异常、失败请求 | 通过 | 浏览器诊断输出 |

> 说明：隔离实例的 Host 是 0.5.0，会持久化 `clarity` 字段；真实桌面端当前运行的还是旧 Host，
> Client 端因此加了 `localStorage['dsh-ui-customizer:clarity']` 兜底（与页签开关同一套做法），
> 旧 Host 丢弃该字段时浏览器仍记住开关与强度，等 profile 重载后由 Host 接管。

## 8. 2026-11-11 17:33 切换页签的滚动位置恢复

用户反馈「切换页签再切回来，之前打开的页面会被刷新」。复现确认：**不是浏览器整页刷新**
（切换前后 `window` 上的探针仍在，console 也没有清空），而是外壳 `main` 是 keyed slot：
切走会卸载当前条目，切回重新挂载，所以页面滚回顶部、面板按自身逻辑重新取数。

插件层能做的是恢复滚动位置，已在 `ViewTabs` 中加入 `captureViewScroll` / `restoreViewScroll`：

| 断言 | 结果 | 证据 |
| --- | --- | --- |
| 切换前后页面不整页刷新：`window.__dshProbe` 仍为 `alive` | 通过 | 浏览器 eval 探针 |
| 界面定制面板滚到底（`scrollTop=1291.5`）→ 切到会话页签 → 切回，`scrollTop` 恢复为 1291 | 通过 | `screenshots/tabs-scroll-restore.png` + eval 读数 |
| 长会话滚到中部（`scrollTop=1224`，总高 4275）→ 切面板 → 切回会话，`scrollTop` 恢复为 1224 | 通过 | eval 读数 |
| 恢复在异步内容高度不足时按帧重试（最多 30 帧），不会把 `scrollTop` 写到越界值 | 通过 | 实现 + 读数 |
| 离线单测新增滚动恢复契约检查；`node test/smoke.mjs` 51 项通过 | 通过 | smoke 输出 |

> 说明：组件内部状态（未提交表单、面板自己的 loading 状态）由 DSH 核心的 keyed slot 卸载决定，
> 插件层无法保留；真正的 keep-alive 需要核心把多个 `main` 条目同时挂载（隐藏而非卸载）。
