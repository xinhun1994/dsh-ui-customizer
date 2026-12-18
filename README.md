# dsh-ui-customizer

界面定制：给 DSH Web 侧栏加一个「界面定制」入口，用来更换界面的**背景颜色**、上传并设置**背景图片**、修改**页面标题**、按最近任务时间排列工作区。设置保存在本机，刷新、重开浏览器、重启 DSH 后都生效。

- **背景颜色**：浅色 / 深色模式分别设置底色，面板、侧栏、输入框、边界与文字色按底色亮度自动派生，浅色与深色主题都不会出现「白底白字」。
- **背景图片**：上传 PNG / JPEG / WebP / GIF（单张 ≤ 12 MB），可设置铺满裁切 / 完整显示 / 平铺、对齐位置、图片不透明度、模糊、遮罩浓度与**面板不透明度**（把面板调透明就能看到图片）。默认面板不透明度 42%、遮罩 20%，保证设置背景图后能直接看出来。
- **自动清晰度保护**：默认开启。插件把当前背景图缩到 48×48 采样，取明暗分位点，按 WCAG 对比度反推「面板至少要不透明到什么程度」，**只升不降**地补齐面板不透明度，再给所有文字与标题加一圈同底色描边；因此图片再亮再花也不会把标题、正文压到看不清。可选「标准（正文 4.5:1）/ 严格（正文 7:1）」，面板里实时显示是否自动提升以及提升到多少。
- **强调色**：可选，用于主按钮、选中态与高亮。
- **页面标题**：同一份标题文字同时用于**窗口标题**（任务栏 / 浏览器标签页，可继续拼接当前会话名 `标题 — 会话名`）和**左上角侧栏标题**（替换 `deepseek HARNESS` 字标，可单独关闭）；留空则恢复默认 `DeepSeek Harness`。
- **工作区排序**：默认开启。侧栏「工作区」按各自**最近一次任务的活动时间**从新到旧排列，最近有任务的工作区排在最上面；关闭后保持当前顺序、不再自动调整。
- **一键预设**：原生 / 海盐 / 樱粉 / 森林 / 暮紫 / 素墨。

所有设置由一个总开关控制：关闭「启用换肤」后界面立即回到 DSH 原生外观（背景图与标题覆盖同时撤下），但设置仍保留。

## 实现方式

插件分为两半：

| 半 | 文件 | 职责 |
| --- | --- | --- |
| Host | `index.js` | 设置与图片落盘、上传解码 / 魔数校验、同源路由；不碰 DOM |
| Client | `client.js` | 面板 UI + 外观投影；`ctx.theme.overrideTokens` 叠加 token 层、`body::before` 画背景图、`MutationObserver` 改标题与侧栏字标 |

- 主题色**不改 DSH 核心**：通过 `ctx.theme.overrideTokens('dsh-ui-customizer', { '<token>': { light, dark } })` 叠加一层 token 覆盖，卸载插件或关闭开关时这一层被整体移除，原生主题不受影响。
- 深色模式单独生效：同一份 token 覆盖带 `light` / `dark` 两个值，由 DSH 的主题运行时按当前配色挑选，因此切换浅色 / 深色时不需要重新计算。
- 背景图是 `body::before` 的固定定位层，垫在应用外壳之下；`html[data-dsh-ui-customizer="on"]` 作用域保证卸载后样式不残留。
- 自动清晰度保护分三步：① 用同源 `media` 路由把背景图画到 48×48 canvas，`summarizePixels` 取 5% / 50% / 95% 三个明暗分位点（同时记录该分位的 sRGB 颜色）；② `buildClarityPlan` 把「图片不透明度 + 遮罩」复合后的背景色，与浅色 / 深色两套底色和文字色做二分求解，得到让所有分位点都达到目标对比度的**最小面板 alpha**，取两套主题的较大值，再与用户滑块取 `max`（绝不调低）；③ `buildStylesheet` 在 `html[data-dui-clarity="on"]` 下给 `body` 与 `h1..h6` 加 1px 同底色 `text-shadow` 描边，标题描边略宽。图片还没测量完或读取失败时按 55% 的保守值保护，测量完成后自动重算并刷新面板状态。
- 清晰度开关与强度额外镜像到 `localStorage['dsh-ui-customizer:clarity']`：正在运行的旧 Host 半不认识 `clarity` 字段时，保存响应会把它丢掉，浏览器用这份镜像接住，等 profile 重载、新版 Host 接管后再以 Host 为准。
- 页面标题用 `MutationObserver` 观察 `<title>`：DSH 每次切换会话 / 面板都会写标题，插件在它写完之后再改成「自定义标题（— 会话名）」，并在清空自定义标题时把 DSH 自己写的标题还回去。
- 侧栏标题复用侧栏品牌槽的语义节点 `[data-slot="sidebar.brand.name"]`：注入样式隐藏官方字标、用 `::after` 画出标题文字，并用第二个 `MutationObserver` 在侧栏重渲染后补写；桌面窗口是无边框的，标签页标题本身不可见，所以这是「页面标题」在界面中最直观的落点。
- 面板编辑即时预览、450 ms 防抖保存；保存失败保留草稿并显示可重试错误，不会把用户输入吞掉。
- 工作区排序是一个**无渲染**的 `shell.overlay` 占用：用外壳的 `useSessions` / `useWorkspaces` 标准 Hook 读会话活动时间，算出目标顺序后调用 Client 侧的 `ctx.workspaces.insertBefore(...)`，写的就是侧栏手动拖拽所用的那份**持久工作区顺序**（Host 端 `workspaceIds`）。因此排序结果刷新、重启后保持，也会和手动拖拽互相覆盖；撤销只能手动拖回或重新排序。`600 ms` 防抖、目标顺序未变化不写、Host 拒绝时记住该目标顺序并停止重试，避免反复写盘。

## 配置

配置写在 profile 的 `cordis.patch.yml` 中该行的 `config` 下，全部可选：

```yaml
- id: ui-customizer
  name: 'dsh-ui-customizer'
  config:
    dataDir: ''            # 设置与背景图目录；留空用 $DSH_HOME/dsh-ui-customizer
    maxImageBytes: 12582912  # 单张背景图最大字节数（默认 12 MB）
```

## 数据与接口

```
$DSH_HOME/dsh-ui-customizer/
  settings.json   # { version, settings, images, updatedAt }，原子写；损坏时备份为 .corrupt-<ts>.json
  images/         # bg-<ts><rand>.png|jpg|webp|gif
```

`settings.json` 当前为 version 2：v1 的默认 `panelOpacity:62` / `dim:35` 会让背景图几乎看不见，v2 把默认值改为 42 / 20；读取到 v1 文件且这两个字段仍是旧默认值时会自动迁移，用户显式调过的值保持不动。`workspaces.sortByRecent` 与 `clarity.enabled` 是后续新增字段，默认都是 `true`；`clarity.level` 默认 `balanced`，旧文件缺这些字段时按默认值补齐。旧版遗留的 `tabs` 字段会被 Host 规范化时直接丢弃，不会再写回响应；背景图的采样结果只存在内存里（按图片 id 缓存最近 8 张），不落盘。

只注册回环地址可访问的同源路由，供面板自身使用：

- `GET  /api/dsh-ui-customizer/settings` — 设置 + 已上传图片清单
- `POST /api/dsh-ui-customizer/settings` — 保存 `{ settings }`（Host 端逐字段规范化 / 钳制，非法值回落到默认值）
- `GET  /api/dsh-ui-customizer/images` — 图片清单
- `POST /api/dsh-ui-customizer/images` — 上传 `{ name, dataUrl }`（base64 data URL；校验声明类型 + 文件头魔数）
- `DELETE /api/dsh-ui-customizer/images?id=<id>` — 删除图片；若正被使用则同时清空背景图
- `GET  /api/dsh-ui-customizer/media/<id>` — 读取图片字节（长缓存）
- `GET  /api/dsh-ui-customizer/health` — 存活检查

所有路由都经过 loopback + Host 头 + 同源校验；请求体有大小上限；图片只接受 PNG / JPEG / WebP / GIF，文件名与图片 ID 都由 Host 生成，磁盘路径不会出现在响应里。

## 安装

把插件挂到目标 profile（以桌面端为例）：

```powershell
node verify/mount-plugin.mjs "$HOME\.dsh\profiles\desktop" dsh-ui-customizer "D:\ai-product\dsh-plugins\dsh-ui-customizer"
```

首次新增 bundle 需要重启一次运行中的 DSH；之后可以在 profile 的 `cordis.patch.yml` 里加同 id 行，借配置热重载更新。更新插件代码后，Host 半会随 profile 热重载重新实例化，Client 半需要页面刷新一次（或重启 DSH）才会加载新的 `client.js`。

卸载：

```powershell
node verify/mount-plugin.mjs "$HOME\.dsh\profiles\desktop" dsh-ui-customizer "D:\ai-product\dsh-plugins\dsh-ui-customizer" --remove
```

## 验证

```powershell
cd D:\ai-product\dsh-plugins\dsh-ui-customizer
node test/smoke.mjs
```

覆盖：清单与 bundle patch 形状、Client 半在假模块加载器中的注册（id / inject / 面板与侧栏参数 / 中英字典键集与占位符一致 / 侧栏标题钩子）、Host 路由挂载、默认读取（v2 默认值 + 工作区排序 / 清晰度保护默认开启）、字段钳制与颜色校验、v1 设置自动迁移、真实 PNG 上传落盘、图片服务字节与 content-type、非法载荷拒绝、删除图片清空引用、非回环请求 403、工作区排序纯函数（按最近活动排序 / 相同时间保持原序 / 最少移动序列 / 忽略未知 id）、清晰度保护纯函数（像素分位点 / 暗图自动提不透明度 / 从不调低用户值 / 开关生效 / 未测量时保守保护 / token 使用提升后的 alpha）、页签功能移除回归（源码无残留 / 字典无残留键 / 旧 `tabs` 字段被 Host 丢弃）、AI 标记成对且 ID 唯一（校验 `index.js` / `client.js` / `cordis.patch.yml` / `icon.svg`，Begin/End 的 ID、日期、工具名一致）。

改动后的界面验证方式见 `test/report.md`（隔离 DSH 实例 + 浏览器逐项断言与截图）。

## 已知限制

- 背景图只支持一张（浅色 / 深色共用），不支持按主题分别配图；也没有裁切工具，图片按「铺满裁切 / 完整显示 / 平铺」呈现。
- 侧栏标题依赖侧栏品牌槽的语义节点 `[data-slot="sidebar.brand.name"]`（DSH 0.2.x 的稳定钩子）；DSH 若调整该插槽结构，需要用新的选择器同步。欢迎页大标题「探索未至之境」属于产品文案，不在可替换范围内。
- 为让背景图透出，插件会覆盖 `--dsw-alias-bg-base`、`--dsw-specific-sidebar-fill` 等一小组底色 / 文字 / 边界 token；若将来 DSH 调整 token 名称，外观效果可能需要同步更新（面板本身不依赖这些 token 渲染）。
- 自动清晰度保护按**整张图的明暗分位点**统一计算一个面板不透明度，不按屏幕上每块区域分别调整；图片里有极小面积的纯黑 / 纯白细节时，可能把整体不透明度推得偏高（这是为了在任何区域都不丢字）。想更透一点可把「保护强度」调到标准或直接关闭，面板滑块与图片参数仍然完全可控。
- 工作区排序会改写 DSH 持久的工作区顺序（与手动拖拽同一份数据）：想恢复自己的排列，在面板里关掉「按最近任务时间排序」后再手动拖一次。判定「最近任务」用会话的 `updatedAt`（最近一次用户输入 / steer 的时间），已归档会话不参与；只有加载了会话摘要的工作区可比较，从未有过会话的工作区排在有任务的工作区之后。
- 面板与「界面定制」入口是全局的，不绑定具体会话；标题里的会话名取自 DSH 自己写入的标题，DSH 未显示会话标题时只显示自定义标题。
- 上传的图片与设置只存在本机，不随会话同步。
