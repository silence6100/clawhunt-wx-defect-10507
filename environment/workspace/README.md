# 校园二手交易小程序（评测示例工程）

原生小程序写法的商品发布 / 编辑 / 列表 / 详情 / 消息中心工程，零第三方依赖，可在 Node 20 下直接运行页面逻辑与本地 mock 后端。

## 目录

```
app.js / app.json           小程序入口（globalData、tabBar 配置）与页面注册
config.js                   baseUrl 等运行配置
utils/request.js            Promise 化请求封装（统一错误归一化）
utils/format.js             元/分换算与价格展示
utils/validators.js         发布/编辑表单校验
utils/store.js              全局状态：收藏集合、未读计数、订阅与持久化
services/goods.js           商品与消息相关接口调用
pages/list                  列表页（分页、触底加载、下拉刷新、收藏标记、未读提示）
pages/detail                详情页（收藏切换、进入编辑）
pages/publish               发布页
pages/edit                  编辑页
pages/messages              消息中心（未读列表、全部已读、单条已读）
mocks/server.js             本地 mock 后端（Node 标准库 http，内存数据，固定种子）
```

## 本地运行

```bash
node mocks/server.js          # 默认监听 http://127.0.0.1:3000
# 或指定端口：PORT=3100 node mocks/server.js
```

mock 服务提供：

- `GET /api/goods`、`GET /api/goods/:id`、`POST /api/goods`、`PUT /api/goods/:id`
- `GET /api/messages`、`POST /api/messages/read-all`、`POST /api/messages/:id/read`

统一返回 `{ code, data }`；`code === 0` 表示成功。服务端不校验表单（校验由客户端负责），并在 `state.created` / `state.updated` 中记录收到的每一个请求体，便于自测观察。`POST /api/goods` 对请求体里的 `clientRequestId` 做幂等去重（同一 key 只创建一件商品）。

## 页面运行时说明

页面文件是标准 CommonJS 模块，调用全局 `Page({...})` 注册，应用入口调用 `App({...})`；在 Node 中自测时注入：

```js
global.wx = { request(opts){...}, showToast(o){...}, chooseMedia(o){...}, setTabBarBadge(o){...}, ... };
global.Page = (def) => { pageDef = def; };
global.App = (def) => { appDef = def; };
require('./pages/publish/index.js');
```

`setData` 需支持路径写法（如 `'form.title'`）；同一进程内同一模块只加载一次（页面之间共享 `utils/store.js` 单例）；`getApp()` 返回应用实例。

## 数据与授权

- 全部代码为本仓库原创，MIT 许可。
- 数据为程序合成的示例商品（12 条）与示例消息（8 条），不含真实用户信息、订单或凭证。
- 无第三方代码或素材；运行时仅依赖 Node 标准库。
