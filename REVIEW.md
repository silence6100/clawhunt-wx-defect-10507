# REVIEW.md — verifier 独立复核清单

> 复核目标：确认 verifier 是「工程师独立设计」的黑盒判分器——只依赖题面公开契约，不依赖参考解的内部结构；对不完整实现与规避实现有判别力；对不同正确实现都放行。

## 1. 验收标准映射

| 验收标准（买方） | 题包中的落实 | 复核方式 |
| --- | --- | --- |
| 1. 任务说明、初始 workspace、参考解、verifier 齐全 | `instruction.md`、`environment/workspace`、`solution/`、`tests/` | 逐件核对存在且自洽；`task.toml` 指向正确 |
| 2. 环境能独立启动并稳定复现 | `environment/Dockerfile`（node:20-alpine，无网络）、`mocks/server.js` 固定种子、`tests/harness/mock_server.js` 随机端口 | 本机 Node 20/22 实跑：空提交 0、参考解 1；重复运行结果一致（固定种子、端口 0 由内核分配） |
| 3. verifier 独立设计复核，覆盖功能与回归，含正确性/交互检查 | 11 个用例文件 45 条用例；参考解与 verifier 分目录、分作者视角编写；覆盖 A–I 全部契约 | 逐条对照 A–I（见 §2）；检查断言只碰 `data`、`wx.__rec`、mock `state` |
| 4. 不完整实现与规避测试不通过；不同正确实现均通过 | 20 项单点回退变异全 0（`selftest/mutation.py`）；空提交 35/45 失败；第二实现 45/45 通过 | 审阅变异表（§3）；确认断言不含内部函数名/文件结构；确认替代实现路径（另一套 store/validators/format/publish/edit）通过 |
| 5. 附来源与授权说明 | README「来源与授权」；workspace/README；代码文件头 | 确认 MIT、原创、合成数据、无第三方依赖 |

## 2. 用例 → 契约映射（45 条）

| 文件 | 条数 | 覆盖契约 | 断言手段 |
| --- | --- | --- | --- |
| `publish.core.test.js` | 6 | A 金额；B 校验（标题/描述/价格/边界/trim/分类） | `posts()` 请求体 + `toasts/modals` + `data.submitting` |
| `publish.images.test.js` | 5 | C 图片（截断 9、去重、补足、已满提示、删除） | `__chooseQueue` 注入 + `data.form.images` + 提示记录 |
| `publish.submit.test.js` | 3 | D 防连点、失败复位可重试、成功态与返回 | 请求条数、`state.goods.length`、`navigations` |
| `edit.test.js` | 6 | E 回填/保存载荷；D 防连点/失败复位；B 价格拦截；C 图片一致 | `puts()` 载荷、`data.form` |
| `idempotency.test.js` | 4 | F `clientRequestId` 格式、重试复用、内容变化换新、成功后换新 | 两次请求体 key 对比 + `state.goods.length` + `state.idem` |
| `state.favorites.test.js` | 4 | G 收藏跨页即时同步、取消、持久化、多商品计数 | 已打开 list 实例 `data.items[i].favorited`/`favCount` |
| `state.unread.test.js` | 4 | G 未读来源与徽标、全部已读、单条已读 | `data.unread`、`wx.__rec.badges`（set/remove，index=1） |
| `compat.legacy.test.js` | 4 | H 旧缓存 4 种写法、损坏降级、合并升级写回 | 预置 storage → 页面 `favCount`/`favorited`；写回结构 |
| `compat.goods.test.js` | 5 | H 商品字段缺省降级（列表/详情/编辑/保存） | `state.goods.push` 注入脏数据 → 页面字段与 PUT 载荷 |
| `regression.test.js` | 4 | I 列表分页、详情加载、缺 id、跳转 URL | 请求计数、`data.page/finished`、`navigations` |

## 3. 判别力复核（变异 → 结果）

见 `SELFTEST.md` / `selftest/selftest_result.json`：E0 空提交 reward=0（10/45 通过，35 失败）；ORACLE=1（45/45）；M1–M20 全 0；ALT=1（45/45）。

- 每个变异只回退一处逻辑，其余保持参考解 → 失败用例数 1–7 条，定位明确。
- 空提交下仍通过的 10 条用例属于「正向保护用例」（合法边界可通过、删除图片、分类选择、成功态、列表分页、详情加载、缺 id、跳转、新键损坏降级、同模块持久化）——它们的存在是为了防止**过严**的修复（如把校验写得过紧导致合法边界被拒），不构成对缺陷工程的放行（总分仍为 0）。

## 4. 防规避检查

- 断言不看内部函数名/文件名/源码结构；不 `require` 被测工程除页面文件外的内部模块（页面通过 `Page()` 注册后被驱动）。
- 不能通过写死 data 过关：所有状态字段变化都由真实 HTTP 往返（`wx.request` 打到 `tests/harness/mock_server.js`）或 `wx.chooseMedia` 注入驱动；每次用例前 `app.reset()` + `wx.__reset()` + `resetModules()` 清空状态。
- 不能通过改 `mocks/server.js` 过关：评测用 `tests/harness/mock_server.js` 独立副本。
- 不能通过「延时/轮询等响应」规避连点测试：`submit()` 同步连点 3 次后只统计发出的请求条数，任何在请求期间未置 `submitting` 或未守卫的实现都会产生 ≥2 条请求。
- 幂等不能用「客户端本地缓存结果不重发」规避：重试用例要求第二次请求真实发出（`posts().length===2`）且复用同一 key，由服务端去重。
- 跨页同步不能用「重新 onLoad/onShow 才刷新」规避：断言在**不重新加载**已打开列表页实例的前提下检查其 `data` 变化。

## 5. 边界与已知取舍

- `state.favorites`/`state.unread` 断言消费的是「已打开的列表页实例」，因此要求实现采用订阅（或等价推送）机制；题面 G 已明确说明。
- `wx.setTabBarBadge({index:1})` 的 index 取值绑定 `app.json` 的 tabBar 顺序（首页 0、消息 1），题面 G 已写明。
- 身份校验（登录/鉴权）、真实微信登录与支付不在本题范围（题面无此契约）。
- 用例默认 `waitFor` 超时 1500ms；本机参考解全量约 2s，余量充足。
