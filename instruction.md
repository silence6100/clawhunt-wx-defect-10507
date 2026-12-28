# 修复校园二手小程序「发布 / 编辑商品」与跨页状态同步缺陷（专家档）

## 背景

`/workspace` 是一个校园二手交易小程序工程（原生小程序写法，可在 Node 20 下运行页面逻辑）。页面包括：

- `pages/list`：商品列表（分页、下拉刷新、收藏标记、未读提示）
- `pages/detail`：商品详情（收藏切换、进入编辑）
- `pages/publish`：发布闲置
- `pages/edit`：编辑商品
- `pages/messages`：消息中心（未读列表、全部已读、单条已读）

工程内置本地 mock 后端（`mocks/server.js`，纯 Node 标准库），用于复现与自测；不依赖微信开发者工具、AppID 或外网。

本仓库来自真实迭代中的一次「功能上线后集中报障」：发布/编辑表单与金额处理存在 6 处缺陷，商品发布缺少幂等保护，收藏与未读计数在两个 tab 页之间不同步，升级后旧版本缓存（`fav_ids`）的收藏丢失，且历史商品记录字段缺省时页面会显示 `undefined` / `NaN`。

## 运行方式

```bash
# 1) 启动本地 mock 后端（默认 127.0.0.1:3000）
node mocks/server.js

# 2) 页面逻辑是标准 CommonJS 模块，由 Page() 注册、App() 注册应用；可在 Node 中用桩对象加载页面并驱动事件自测：
#    - 全局注入 wx 桩（request / showToast / showModal / navigateBack / chooseMedia / setStorageSync /
#      getStorageSync / setTabBarBadge / removeTabBarBadge / ...）
#    - global.Page = (def) => { ... } 捕获页面定义；global.App = (def) => { ... }，并用 global.getApp() 取应用实例
#    - 用 require('./pages/publish/index.js') 加载页面；setData 需支持 'form.title' 这类路径写法
#    - 同一进程内同一模块只加载一次（与真实小程序一致），页面之间共享同一个 store 模块单例
```

接口约定（`mocks/server.js` 已实现）：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/goods?page=&pageSize=` | 列表，返回 `{ code:0, data:{ items, total, page, pageSize } }` |
| GET | `/api/goods/:id` | 详情，返回 `{ code:0, data:goods }`；不存在时 404 |
| POST | `/api/goods` | 新建，body 见下；返回 `{ code:0, data:{ id } }`；**带 `clientRequestId` 时按 key 幂等去重** |
| PUT | `/api/goods/:id` | 更新，body 见下；返回 `{ code:0, data:{ id } }` |
| GET | `/api/messages` | 消息列表与未读总数，返回 `{ code:0, data:{ items, unread } }` |
| POST | `/api/messages/read-all` | 全部置为已读，返回 `{ code:0, data:{ unread } }` |
| POST | `/api/messages/:id/read` | 单条已读，返回 `{ code:0, data:{ unread } }` |

提交载荷（发布与编辑一致）：

```json
{ "title": "string", "description": "string", "priceCents": 1990, "images": ["..."], "category": "book" }
```

- 后端不做表单校验（直接落库），**所有输入校验必须在客户端完成**；后端异常时返回 HTTP 5xx 与非 0 `code`。
- `POST /api/goods` 幂等语义：请求体中的 `clientRequestId` 为非空字符串时，同一 key 只创建一件商品；重复请求返回第一次创建的 `id`，不再新增记录。
- 消息数据：8 条（其中 6 条未读），`items` 元素形如 `{ id, type, title, body, read, goodsId, createdAt }`。

`mocks/server.js` 的 `state` 上还有评测控制项（自测时可改）：`failNextCreate` / `failNextUpdate`（下一次写请求直接 500，不落库）、`createThenFail`（本次写入成功但响应返回 500，模拟「服务端已成功、客户端超时/失败」）、`created` / `updated`（收到的原始请求体）、`idem`（key → 商品 id）。

## 现象（复现路径）

1. **金额算错**：发布页价格填 `19.9` 提交后，mock 服务收到的 `priceCents` 是 `1989`；填 `1.15` 得到 `114`。期望是精确的整数分。
2. **非法内容能提交**：标题只填空格可以直接发布；标题 50 个字、描述 600 个字可以发布；价格填 `0`、`-5`、`12.345`、`abc`、`100000` 都能发出请求。
3. **图片列表异常**：一次选择 12 张图片会全部进入 `form.images`；同一路径重复选择会重复出现；超过上限没有任何提示。
4. **连点重复提交**：在发布按钮上快速连点 3 次，mock 服务收到 3 条 `POST /api/goods`，产生 3 件商品；编辑页连点保存同理。
5. **失败后卡死**：发布/保存请求失败（如后端 500）后，`data.submitting` 一直是 `true`，按钮保持 loading，用户无法重试。
6. **编辑回填丢字段**：进入编辑页后，只有标题与价格有值，描述、图片、分类都是空的；直接保存会把这三项清空提交。
7. **网络抖动后重试出现重复商品**：发布请求已被服务端落库，但响应失败（超时 / 500）。用户再次点「发布」，服务端多出一件完全相同的商品；抓包看两次请求体里没有任何可用于去重的标识。
8. **收藏 / 未读跨页不同步**：
   - 详情页点「收藏」后返回列表页，列表卡片上没有收藏标记、`favCount` 不变；只有杀掉小程序重进才出现。
   - 消息页点「全部已读」后，底部消息 tab 的角标不消失，列表页顶部的未读数仍是旧值；点某一条消息已读，未读数也不变。
9. **升级后旧收藏丢失**：旧版本把收藏写在 storage 的 `fav_ids` 键下（逗号分隔字符串，例如 `'g_004, g_008'`；也出现过 `[{ id: 'g_006' }]` 数组或 `{ g_001: true }` 映射）。当前版本只读 `campus_market_state_v2`，老用户收藏被清空；而当新键里是损坏内容（例如非 JSON 字符串）时，页面收藏数直接异常。
10. **旧商品数据导致异常**：历史商品记录可能缺 `title` / `description` / `images` / `category`，或 `priceCents` 为数字字符串 `'2611'` / `null`。列表出现 `undefined` 标题，详情金额出现 `NaN`，编辑页回填后无法保存。

## 期望行为（验收契约）

### A. 金额换算
- 页面以「元」输入，接口以「分」为整数提交；任意合法输入（`0.1`、`0.07`、`1.1`、`19.9`、`19.99`、`100.01`、`1234.56`、`99999.99` 等）换算结果必须是精确整数分，不得有浮点误差。

### B. 表单校验（不通过时不得发出提交请求，且必须提示用户；发布页与编辑页一致）
- 标题：去除首尾空白后长度 1–40 个字（全空白视为空）。
- 描述：去除首尾空白后长度不超过 500 个字（允许为空）。
- 价格：必填；格式为最多两位小数的正数；范围 0.01–99999.99 元（即 1–9999999 分）。
- 通过校验后，提交的 `title`、`description` 使用去除首尾空白后的文本；`priceCents` 为对应整数分。
- `selectCategory(e)`（`e.currentTarget.dataset.category`）切换分类后，提交的 `category` 为所选分类；未选择时默认 `book`。

### C. 图片列表（发布页与编辑页一致）
- 图片总数不得超过 9 张；单次选择超过剩余额度时，只保留到 9 张为止（按选择顺序，已有图片在前），并给出提示（`wx.showToast` 或 `wx.showModal` 均可）。
- 同一路径（无论同次还是跨次选择）只保留一次。
- 已达到 9 张时再次选择图片应直接提示，不新增。
- 删除图片（`removeImage`，`dataset.index`）保持可用。

### D. 提交与加载态（发布页与编辑页一致）
- 提交进行中再次触发 `submit` 必须被忽略：同步连点 3 次只产生 1 次请求。
- 无论请求成功还是失败，请求结束后 `data.submitting` 必须复位为 `false`。
- 成功：提示文案包含「成功」，并调用 `wx.navigateBack()`（且只返回一次）。
- 失败：给出错误提示（`wx.showToast` 或 `wx.showModal`），不返回上一页；之后可以再次提交并成功。

### E. 编辑页回填与保存
- `onLoad({ id })` 拉取详情后，`data.form` 中 `title`、`description`、`priceYuan`、`images`、`category` 必须与详情接口返回一致（经 H 的降级规则处理），且 `data.loaded === true`；`priceYuan` 为两位小数字符串（如 `26.11`）。
- 保存时未修改的字段（描述、图片、分类）必须原样提交，不得被清空。

### F. 幂等与安全重放
- 发布请求体必须包含 `clientRequestId`：字符串，8–64 位，由字母、数字、下划线、连字符组成（`^[A-Za-z0-9_-]{8,64}$`）。
- 同一份表单内容在提交失败（已提示错误且 `submitting` 复位）后再次提交，必须复用**同一个** `clientRequestId`；表单任一字段发生变化后再次提交，必须使用**新的** `clientRequestId`；一次提交成功后再次发布（即使内容完全相同）也必须使用**新的** `clientRequestId`。
- 由此：服务端已落库但响应失败（超时 / 500）后用户重试，服务端最终只有 1 件新商品（评测 mock 对相同 key 返回同一 `id`，不新增）；表单内容改变后重试应正常新增 1 件。
- 编辑（PUT）不要求 `clientRequestId`。

### G. 跨页状态一致性（收藏与未读）
- 收藏集合与未读计数是全局共享状态：页面在打开时读取并订阅其变化；任一页面的变更必须**即时**同步到其它已打开页面实例的 `data`（无需重新加载页面）。
- 收藏：
  - `toggleFavorite()` 后详情页 `data.favorited` 翻转，并给出包含「收藏」的提示；
  - 已打开的列表页实例中，对应商品的 `favorited` 与 `data.favCount` 立即同步；取消收藏同理；
  - 状态持久化到 storage（新结构见 H），重新打开的列表页 / 详情页保持一致。
- 未读：
  - 未读数来自 `GET /api/messages` 的 `unread`；列表页 `onLoad` / `onShow` 与消息页 `onLoad` 都要刷新未读；
  - tabBar 徽标与未读同步：未读 > 0 调 `wx.setTabBarBadge({ index: 1, text: String(unread) })`；未读 = 0 调 `wx.removeTabBarBadge({ index: 1 })`（`index: 1` 即 tabBar 第 2 项「消息」）；
  - 消息页 `data.unread` 与列表页 `data.unread` 始终一致；
  - `markAllRead()` 后：消息页 `data.unread === 0`、所有消息 `read === true`、已打开的列表页 `data.unread === 0`、徽标被移除（最后一次徽标调用为 `removeTabBarBadge({ index: 1 })`）；
  - `readOne(e)`（`e.currentTarget.dataset.id`）后：该条消息 `read === true`，未读数减 1，列表页 `data.unread` 与徽标同步为新的未读数。

### H. 兼容旧数据
- 旧收藏缓存 `fav_ids`（storage 键）必须兼容并可读出：`'g_004, g_008'`（逗号分隔字符串，可含空格）、`['g_004']`、`[{ id: 'g_004' }]`、`{ g_004: true }`。
- 新键 `campus_market_state_v2`：
  - 正常结构为 `{ v: 2, favorites: ['g_004', ...], readIds: [...] }`；
  - 新键里 `favorites` 为数组（即使为空数组）时以新键为准，不再回退旧键；
  - 新键内容损坏（非 JSON 字符串、非对象等）或缺少 `favorites` 时，回退读取 `fav_ids`；两者都没有则为空收藏，不得抛错；
  - 收藏变化后以新结构写回 `campus_market_state_v2`（`favorites` 为 id 数组），使旧键不再被重复读取。
- 商品记录字段缺省降级（列表、详情、编辑回填一致）：
  - `title` 缺失 / 为 null / 全空白 → `未命名商品`；
  - `description` 缺失 / null → `''`；
  - `images` 缺失 / null / 非数组 → `[]`；
  - `category` 缺失 / null / 空串 → `book`；
  - `priceCents` 为数字字符串（如 `'2611'`）时按数字解析为 2611；缺失 / null / 空串 / 非法 → 0（详情展示为 `0.00`）。
- 编辑页对降级后的旧数据（如 `title` 缺失、`priceCents` 为 `'2611'`）应能直接保存：`PUT` 载荷为降级后的值（`title: '未命名商品'`、`priceCents: 2611`、`images: []`、`category: 'book'`、`description: ''`）。

### I. 不得回归
- 列表页：首屏 10 条；触底加载下一页并追加；到底后（`finished`）不再请求；下拉刷新回到第一页；`data.loading` 正常复位。
- 详情页：按 id 加载并给出 `priceYuan`（两位小数）；缺 id 时进入错误态且不发请求。
- 跳转契约：列表 `goDetail` → `/pages/detail/index?id=<id>`；列表 `goPublish` → `/pages/publish/index`；详情 `goEdit` → `/pages/edit/index?id=<id>`。

## 约束与对外契约

- 运行环境：Node 20（容器 `node:20-alpine`），**零第三方 npm 依赖**；不得访问外网，只允许访问本地 mock 服务。
- 可以新增或修改任意工程文件（`utils/`、`services/`、`pages/`、`app.js` 等）；**不得修改 `mocks/server.js`**，也不得通过写死返回值、绕过 `services/`/`utils/request.js` 直连网络等方式规避真实请求。
- 评测在**单进程**内加载多个页面，同一模块只 `require` 一次（模块单例在页面间共享，与真实小程序一致）；共享状态可放在 `utils/` 模块单例，或 `getApp().globalData`（`App()` 定义与 `getApp()` 在评测运行时可用）。
- 下列页面路径、数据字段与事件名是对外契约，评测脚本会按此驱动页面，请不要改名：
  - 页面：`pages/publish/index.js`、`pages/edit/index.js`、`pages/list/index.js`、`pages/detail/index.js`、`pages/messages/index.js`
  - 发布页 `data`：`form.title`、`form.description`、`form.priceYuan`、`form.images`、`form.category`、`submitting`
  - 编辑页 `data`：同上，另有 `goodsId`、`loaded`
  - 列表页 `data`：`items`（每项含 `id`、`title`、`images`、`favorited`）、`page`、`total`、`loading`、`finished`、`favCount`、`unread`
  - 详情页 `data`：`goods`（含 `id`、`title`、`description`、`images`、`category`、`priceYuan`）、`loading`、`error`、`favorited`
  - 消息页 `data`：`items`（每项含 `id`、`type`、`title`、`body`、`read`）、`unread`、`loading`
  - 事件处理：`onInput(e)`（字段名在 `e.currentTarget.dataset.field`）、`selectCategory(e)`（`dataset.category`）、`chooseImages()`、`removeImage(e)`（`dataset.index`）、`submit()`、`toggleFavorite()`、`markAllRead()`、`readOne(e)`（`dataset.id`）
  - 交互：提示用 `wx.showToast` / `wx.showModal`；返回用 `wx.navigateBack()`；选图用 `wx.chooseMedia({ count, mediaType:['image'], success })`；徽标用 `wx.setTabBarBadge` / `wx.removeTabBarBadge`；本地存储用 `wx.setStorageSync` / `wx.getStorageSync`
  - 列表/详情：`onLoad`、`onShow`、`onReachBottom`、`onPullDownRefresh`、`goDetail`、`goPublish`、`goEdit`

## 交付要求

- 修复后的完整工程源码（保持原有目录结构，可新增文件）。
- 一段简短的修复说明：每个现象对应的改动点，以及你如何自测验证。

## 评分

- 全部 45 条行为用例通过记 1 分，任一失败记 0 分（黑盒断言：只通过 `wx.*` 桩记录、页面 `data` 与 mock 服务收到的 HTTP 请求判断，不检查内部函数名或代码写法；不要求特定实现方式）。
