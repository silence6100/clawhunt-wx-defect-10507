# SELFTEST.md — 自测与变异矩阵记录

- 环境：Windows 11 + Git Bash；Node v22.23.4（兼容 Node 20）；Python 3.13（仅用于跑自测脚本，不参与评测）。
- 命令：`python selftest/mutation.py`（每次运行把 `environment/workspace` 复制到临时目录，按需覆盖参考解 / 变异 / 第二实现，再执行 `bash tests/test.sh`，读 `REWARD_FILE`）。
- 原始结果：`selftest/selftest_result.json`（本次运行 23 行，ALL_OK=True）。

## 1. 汇总

| 行 | 场景 | reward | 用例（tests / pass / fail） | 耗时 |
| --- | --- | --- | --- | --- |
| E0 | 空提交（原始缺陷工程） | 0 | 45 / 10 / 35 | 15.5s |
| ORACLE | 参考解（solution/fixed 9 文件） | 1 | 45 / 45 / 0 | 2.3s |
| M1 | 金额换算退回浮点乘法 | 0 | 45 / 42 / 3 | 2.0s |
| M2 | 标题校验不去首尾空白 | 0 | 45 / 44 / 1 | 1.9s |
| M3 | 标题不做长度上限 | 0 | 45 / 44 / 1 | 1.9s |
| M4 | 描述不做长度上限 | 0 | 45 / 44 / 1 | 1.9s |
| M5 | 价格校验退回 parseFloat 版 | 0 | 45 / 43 / 2 | 2.3s |
| M6 | 价格不做上限校验 | 0 | 45 / 44 / 1 | 1.9s |
| M7 | 图片重复路径不去重 | 0 | 45 / 44 / 1 | 1.9s |
| M8 | 图片超过 9 张不截断 | 0 | 45 / 43 / 2 | 2.1s |
| M9 | 图片超限不提示 | 0 | 45 / 43 / 2 | 2.0s |
| M10 | 发布去掉防连点锁 | 0 | 45 / 44 / 1 | 1.9s |
| M11 | 发布失败不复位加载态 | 0 | 45 / 42 / 3 | 4.1s |
| M12 | 幂等键每次重试都重新生成 | 0 | 45 / 44 / 1 | 2.2s |
| M13 | 发布请求不带 clientRequestId | 0 | 45 / 41 / 4 | 2.2s |
| M14 | 编辑回填整对象覆盖丢字段 | 0 | 45 / 38 / 7 | 2.2s |
| M15 | 编辑保存去掉防连点锁 | 0 | 45 / 44 / 1 | 2.0s |
| M16 | 收藏切换不通知其它页面 | 0 | 45 / 42 / 3 | 6.6s |
| M17 | 未读更新不刷新 tabBar 徽标 | 0 | 45 / 41 / 4 | 8.7s |
| M18 | 不兼容旧缓存 fav_ids | 0 | 45 / 42 / 3 | 2.4s |
| M19 | 标题缺省不回退默认值 | 0 | 45 / 41 / 4 | 2.5s |
| M20 | 全部已读不同步全局未读 | 0 | 45 / 44 / 1 | 4.5s |
| ALT | 第二实现（独立写法，6 文件） | 1 | 45 / 45 / 0 | 2.0s |

- 23/23 行与预期一致（空提交 0、参考解 1、20 项单点回退变异全 0、第二实现 1）。
- 空提交下通过的 10 条为正向保护用例（合法边界、删除图片、分类选择、成功态、列表分页、详情加载、缺 id、页面跳转、损坏新键降级、同模块持久化），不改变总分 0。

## 2. 运行记录（关键输出摘要）

```
=== SELFTEST SUMMARY ===
E0 空提交（原始缺陷代码）        reward=0  PASS  15.5s  {'tests': 45, 'pass': 10, 'fail': 35}
ORACLE 参考解                   reward=1  PASS   2.3s  {'tests': 45, 'pass': 45, 'fail': 0}
M1 金额换算退回浮点乘法          reward=0  PASS   2.0s  {'tests': 45, 'pass': 42, 'fail': 3}
...
M20 全部已读不同步全局未读       reward=0  PASS   4.5s  {'tests': 45, 'pass': 44, 'fail': 1}
ALT 第二实现（独立写法）          reward=1  PASS   2.0s  {'tests': 45, 'pass': 45, 'fail': 0}
ALL_OK=True
```

参考解全量 spec 输出末行：`ℹ tests 45 / ℹ pass 45 / ℹ fail 0 / ℹ duration_ms ≈ 1700`，`[reward] written ... = 1`。

## 3. 第二实现（alternate/）差异说明

| 文件 | 参考解写法 | 第二实现写法 |
| --- | --- | --- |
| `utils/format.js` | 正则 + `parseInt` 拆分整数/小数 | 正则分组 + `padEnd(2,'0')` + `Number()`；`centsToYuan` 用整数运算拼串 |
| `utils/validators.js` | 三个独立函数 | 规则表 `RULES` + 循环 `check()` |
| `utils/store.js` | 闭包 state 对象 + `listeners` 数组 | `Set` 订阅表 + 内部 `Set` 收藏集合 + 启动时迁移旧键 |
| `utils/normalize.js` | `normalizeGoods` + `normalizePriceCents` | 默认值表 `DEFAULTS` + `pickText/money` |
| `pages/publish/index.js` | `Promise.then` + 模块级 `pending` | `async/await` + 页面实例 `this.__pending` + `Set` 去重 |
| `pages/edit/index.js` | 路径写法逐字段回填 + 模块函数 | 整对象 `form` 回填（归一化后一次写入）+ `async/await` |

两者均通过全部 45 条用例，说明 verifier 不绑定单一实现路径（`subscribe/emit` 与 `Set` 订阅、模块级与实例级幂等键、路径写法与整对象回填均可）。

## 4. 复跑方法

```bash
cd wx-defect-10507
python selftest/mutation.py           # 约 1 分钟，输出上表并重写 selftest/selftest_result.json

# 单独跑参考解
TMP=$(mktemp -d); cp -r environment/workspace "$TMP/ws"
WORKSPACE="$TMP/ws" bash solution/solve.sh
WORKSPACE="$TMP/ws" REWARD_FILE="$TMP/reward.txt" bash tests/test.sh; cat "$TMP/reward.txt"
```
