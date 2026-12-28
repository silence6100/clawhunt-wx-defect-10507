# 题包：微信小程序「发布 / 编辑商品」缺陷修复（专家档）— ClawHunt #10507

交付物：一道完整的 Harbor 格式「微信小程序 · 缺陷修复（专家）」训练/评测题，对应 ClawHunt 订单 19520（`[客户代发] B5 缺陷修复·微信小程序·专家·#10507`）。

- 任务说明：`instruction.md`（现象、期望行为、契约、评分；不泄露根因位置与修复方式）
- 初始 workspace：`environment/workspace/`（含 8 处功能缺陷 + 3 类系统级问题的可运行小程序工程 + 本地 mock 后端）
- 参考解：`solution/solve.sh` + `solution/fixed/`（9 个文件，覆盖到 workspace）
- verifier：`tests/test.sh` → `tests/run.js`（Node 内置 `node:test`，45 条黑盒用例，写 `/logs/verifier/reward.txt`）
- 第二实现：`alternate/`（6 个文件，与参考解写法不同，用于证明「不同正确实现均通过」）
- 自测矩阵：`selftest/mutation.py` + `selftest/selftest_result.json`
- 复核清单：`REVIEW.md`；自测记录：`SELFTEST.md`

## 目录

```
task.toml                 任务元数据（difficulty=expert、超时、reward 文件等）
instruction.md            题面
environment/
  Dockerfile              FROM node:20-alpine，拷贝 workspace 到 /workspace
  workspace/              初始（带缺陷）工程，见下
solution/
  solve.sh                参考解入口：把 fixed/ 下 9 个文件覆盖进 $WORKSPACE
  fixed/                  参考解文件（utils/format.js、validators.js、store.js、normalize.js、
                          pages/publish|edit|list|detail|messages/index.js）
alternate/                第二实现（format/validators/store/normalize + publish/edit 页面）
tests/
  test.sh                 评测入口（bash tests/test.sh）
  run.js                  运行 tests/cases/*.test.js，聚合结果并写 reward（1/0）
  harness/mini.js         小程序运行时最小复刻（Page/App/getApp、setData 路径、wx.* 桩、徽标/存储记录）
  harness/mock_server.js  评测侧独立 mock 后端（与 workspace/mocks/server.js 行为一致）
  cases/*.test.js         45 条黑盒用例（11 个文件）
selftest/mutation.py      自测矩阵脚本（空提交 / 参考解 / 20 项单点回退变异 / 第二实现）
selftest/selftest_result.json
```

## 初始工程（environment/workspace）

```
app.js / app.json        入口（globalData、tabBar：首页=pages/list、消息=pages/messages）
config.js                baseUrl / timeout
utils/request.js         Promise 化请求封装（统一错误归一化）
utils/format.js          元/分换算（缺陷：浮点乘法取整）
utils/validators.js      表单校验（缺陷：标题不 trim/不限长、描述不限长、价格仅 parseFloat）
utils/store.js           全局状态（缺陷：只读新键、不兼容旧缓存、不通知订阅者、不维护徽标）
services/goods.js        商品与消息接口
pages/list|detail|publish|edit|messages   5 个页面（js/json/wxml）
mocks/server.js          本地 mock：商品 12 条 + 消息 8 条（6 未读）+ clientRequestId 幂等 + 评测控制项
```

## 缺陷清单 · 根因 · 修复对照表

| # | 现象 | 根因（初始代码） | 修复（参考解） | 对应用例 |
| --- | --- | --- | --- | --- |
| B1 | `19.9` → `1989` 分、`1.15` → `114` 分 | `utils/format.js` `yuanToCents` 用 `Math.floor(n * 100)`，浮点乘法误差 | 按字符串拆整数/小数部分换算，`^\d+(\.\d{1,2})?$` 校验后 `intPart*100+decPart` | publish.core：价格精度；edit：保存金额 |
| B2 | 空白标题、41 字标题可提交 | `validateTitle` 只判空、不 trim、不限长 | `toText().trim()` 后 1–40 字 | publish.core：非法输入 / 合法边界 / trim |
| B3 | 501 字描述可提交 | `validateDescription` 恒返回 `''` | trim 后 ≤500 字 | publish.core：非法输入 / 合法边界 |
| B4 | 价格 `0` / `-5` / `12.345` / `abc` / `100000` 可提交 | `validatePrice` 仅 `parseFloat` 判 NaN | 正则两位小数 + 1–9999999 分范围 | publish.core：非法输入；edit：非法价格 |
| B5 | 一次选 12 张全部进入；重复路径重复；无提示 | `chooseImages` 直接 `concat`，不截断、不去重、不提示 | `MAX_IMAGES=9`，已有 9 张直接提示；`chooseMedia` count=剩余额度；逐张去重并在 `current.length>=9` 时截断；溢出提示 | publish.images ×5；edit：图片规则 |
| B6 | 连点 3 次 → 3 条 POST / 3 条 PUT | `submit` 无 `submitting` 守卫 | 入口 `if (this.data.submitting) return` | publish.submit：连点；edit：连点 |
| B7 | 500 后 `submitting` 恒为 true，无法重试 | `.catch` 未复位 `submitting` | 成功/失败分支都 `setData({submitting:false})` | publish.submit：失败复位；edit：失败复位 |
| B8 | 编辑回填只剩 title/price，保存清空描述/图片/分类 | `onLoad` 用 `setData({form:{title,priceYuan}})` 整对象覆盖 | 逐字段路径写法 `'form.description'` 等回填（经归一化） | edit：回填全字段 / 保存载荷 |
| S1 | 服务端已落库但响应失败后重试产生重复商品 | 请求体不带任何去重标识 | 发布载荷带 `clientRequestId`：内容签名不变则复用、变化或成功后换新；失败保留待重放 key | idempotency ×4；publish.submit |
| S2 | 收藏后列表不更新；全部已读后徽标/列表未读不变 | `store.js` 无 `emit`/无徽标；`messages` 只改自身 `data`；`subscribe` 返回空函数 | `store` 增加订阅表 + `emit()`；`setUnread` 同步 `setTabBarBadge/removeTabBarBadge`；`messages` 读写全部经 `store.setUnread`；`toggleFavorite` 持久化后 emit | state.favorites ×4；state.unread ×4 |
| S3 | 升级后旧收藏丢失；新键损坏报错；旧商品数据 undefined/NaN | 只读 `campus_market_state_v2.favorites` 数组；页面直接用原始字段 | `store` 兼容 `fav_ids` 四种旧写法 + 损坏降级 + 新结构写回；新增 `utils/normalize.js` 统一降级（像素级：title→未命名商品、images→[]、category→book、priceCents 字符串/空→数字/0），list/detail/edit 全部走归一化 | compat.legacy ×4；compat.goods ×5 |

回归保护（I）：列表分页/触底/下拉刷新、详情加载与缺 id 错误态、页面跳转 URL —— `regression.test.js` ×4。

## 评测说明

- 入口：`bash tests/test.sh`（容器内 `WORKSPACE=/workspace`，`REWARD_FILE=/logs/verifier/reward.txt`）
- 结果：45 条用例全过 `reward=1`，任一失败 `reward=0`；stdout 为 `node --test` 的 spec 报告。
- 引擎：Node 20/22 内置 `node:test` + `node:assert/strict`，零第三方依赖；单次约 2 秒（冷启动 < 10 秒）。
- 黑盒：只通过 `wx.*` 桩记录（toasts / modals / navigations / badges / requests / storage）、页面 `data` 与 mock 服务收到的 HTTP 请求断言；不读内部函数名、不检查代码结构。

## 本地运行（无 Docker 也可）

```bash
cd wx-defect-10507
# 参考解
TMP=$(mktemp -d); cp -r environment/workspace "$TMP/ws"
WORKSPACE="$TMP/ws" bash solution/solve.sh
WORKSPACE="$TMP/ws" REWARD_FILE="$TMP/reward.txt" bash tests/test.sh
cat "$TMP/reward.txt"          # 1

# 空提交（初始缺陷工程）
TMP2=$(mktemp -d); cp -r environment/workspace "$TMP2/ws"
WORKSPACE="$TMP2/ws" REWARD_FILE="$TMP2/reward.txt" bash tests/test.sh
cat "$TMP2/reward.txt"         # 0

# 自测矩阵（约 1 分钟）
python selftest/mutation.py
```

## 来源与授权

- 全部代码（工程、参考解、第二实现、verifier、mock、种子数据）为本单独立原创，**MIT License**。
- 种子数据为程序合成（12 件示例商品、8 条示例消息），不含任何真实用户数据、订单、AppID、密钥或个人信息。
- 无第三方代码、素材或 npm 依赖；运行时仅用 Node 标准库；构建基础镜像为官方 `node:20-alpine`。
- 交付格式：Harbor 风格题包（task.toml / instruction.md / environment / solution / tests），另附 README、REVIEW、SELFTEST 与第二实现。
