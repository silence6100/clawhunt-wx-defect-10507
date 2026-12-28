# -*- coding: utf-8 -*-
"""自测矩阵：空提交 / 参考解 / 逐项回退变异 / 第二实现，输出 reward 对照表。

用法：python selftest/mutation.py
依赖：Node 20+（node:test）、bash（Git Bash / WSL / Linux 均可）。
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WS = os.path.join(ROOT, "environment", "workspace")
SOLVE = os.path.join(ROOT, "solution", "solve.sh")
TEST = os.path.join(ROOT, "tests", "test.sh")
ALT_DIR = os.path.join(ROOT, "alternate")
ALT_FILES = [
    "utils/format.js",
    "utils/validators.js",
    "utils/store.js",
    "utils/normalize.js",
    "pages/publish/index.js",
    "pages/edit/index.js",
]
TMP = tempfile.mkdtemp(prefix="wxselftest10507_")


def run_suite(workspace):
    rf = os.path.join(TMP, "reward.txt")
    if os.path.exists(rf):
        os.remove(rf)
    env = dict(os.environ, WORKSPACE=workspace, REWARD_FILE=rf)
    t0 = time.time()
    p = subprocess.run(["bash", TEST], env=env, capture_output=True, text=True, encoding="utf-8", errors="replace")
    dt = round(time.time() - t0, 1)
    reward = int(open(rf).read().strip()) if os.path.exists(rf) else None
    out = (p.stdout or "") + (p.stderr or "")
    m = {}
    for l in out.splitlines():
        ls = l.strip()
        if ls.startswith("ℹ tests"):
            m["tests"] = int(ls.split()[-1])
        if ls.startswith("ℹ pass"):
            m["pass"] = int(ls.split()[-1])
        if ls.startswith("ℹ fail"):
            m["fail"] = int(ls.split()[-1])
    return reward, dt, m


def fresh_copy(name):
    d = os.path.join(TMP, name)
    shutil.copytree(WS, d)
    return d


def apply_solution(d):
    subprocess.run(["bash", SOLVE], env=dict(os.environ, WORKSPACE=d), check=True, capture_output=True, text=True, encoding="utf-8", errors="replace")


# (编号, 说明, 文件, 固定代码中的片段, 替换为) —— 每个变异都是「单点回退」，其余保持参考解
MUTANTS = [
    ("M1 金额换算退回浮点乘法", "utils/format.js",
     "  return intPart * 100 + decPart;",
     "  return Math.floor(parseFloat(s) * 100);"),
    ("M2 标题校验不去首尾空白", "utils/validators.js",
     "  const t = toText(title);\n  if (!t) return '请填写商品标题';",
     "  const t = String(title === null || title === undefined ? '' : title);\n  if (!t) return '请填写商品标题';"),
    ("M3 标题不做长度上限", "utils/validators.js",
     "  if (t.length > TITLE_MAX) return '商品标题不能超过 ' + TITLE_MAX + ' 个字';\n",
     ""),
    ("M4 描述不做长度上限", "utils/validators.js",
     "  if (d.length > DESCRIPTION_MAX) return '商品描述不能超过 ' + DESCRIPTION_MAX + ' 个字';",
     ""),
    ("M5 价格校验退回 parseFloat 版", "utils/validators.js",
     "function validatePrice(priceYuan) {\n  const s = toText(priceYuan);\n  if (!s) return '请填写价格';\n  if (!PRICE_RE.test(s)) return '价格格式不正确，最多保留两位小数';\n  const cents = yuanToCents(s);\n  if (!Number.isInteger(cents) || cents < 1) return '价格必须大于 0';\n  if (cents > PRICE_MAX_CENTS) return '价格不能超过 99999.99 元';\n  return '';\n}",
     "function validatePrice(priceYuan) {\n  const n = parseFloat(priceYuan);\n  if (isNaN(n)) return '请输入正确的价格';\n  return '';\n}"),
    ("M6 价格不做上限校验", "utils/validators.js",
     "  if (cents > PRICE_MAX_CENTS) return '价格不能超过 99999.99 元';\n",
     ""),
    ("M7 图片重复路径不去重", "pages/publish/index.js",
     "          if (current.indexOf(p) >= 0) return; // 重复路径忽略\n",
     ""),
    ("M8 图片超过 9 张不截断", "pages/publish/index.js",
     "          if (current.length >= MAX_IMAGES) { overflow = true; return; }\n",
     ""),
    ("M9 图片超限不提示", "pages/publish/index.js",
     "        if (overflow) {\n          wx.showToast({ title: '最多上传 ' + MAX_IMAGES + ' 张图片，已保留前 ' + MAX_IMAGES + ' 张', icon: 'none' });\n        }",
     ""),
    ("M10 发布去掉防连点锁", "pages/publish/index.js",
     "    if (this.data.submitting) return; // 防连点：提交中直接忽略\n",
     ""),
    ("M11 发布失败不复位加载态", "pages/publish/index.js",
     "      .catch((e) => {\n        // 保留 pending：同一内容重试复用同一个 clientRequestId，服务端据此去重\n        this.setData({ submitting: false });",
     "      .catch((e) => {\n        // 保留 pending：同一内容重试复用同一个 clientRequestId，服务端据此去重"),
    ("M12 幂等键每次重试都重新生成", "pages/publish/index.js",
     "    if (!pending || pending.signature !== signature) {\n      pending = { signature: signature, key: newRequestId() };\n    }\n    payload.clientRequestId = pending.key;",
     "    pending = { signature: signature, key: newRequestId() };\n    payload.clientRequestId = pending.key;"),
    ("M13 发布请求不带 clientRequestId", "pages/publish/index.js",
     "    payload.clientRequestId = pending.key;\n",
     ""),
    ("M14 编辑回填整对象覆盖丢字段", "pages/edit/index.js",
     "      this.setData({\n        loaded: true,\n        'form.title': g.title,\n        'form.description': g.description,\n        'form.priceYuan': centsToYuan(g.priceCents),\n        'form.images': g.images.slice(),\n        'form.category': g.category\n      });",
     "      this.setData({\n        loaded: true,\n        form: { title: g.title, priceYuan: centsToYuan(g.priceCents) }\n      });"),
    ("M15 编辑保存去掉防连点锁", "pages/edit/index.js",
     "  submit() {\n    if (this.data.submitting) return; // 防连点\n",
     "  submit() {\n"),
    ("M16 收藏切换不通知其它页面", "utils/store.js",
     "  persist();\n  emit();\n  return s.favorites.indexOf(id) >= 0;",
     "  persist();\n  return s.favorites.indexOf(id) >= 0;"),
    ("M17 未读更新不刷新 tabBar 徽标", "utils/store.js",
     "  s.unread = Math.max(0, Math.round(Number(n) || 0));\n  applyBadge();\n  emit();",
     "  s.unread = Math.max(0, Math.round(Number(n) || 0));\n  emit();"),
    ("M18 不兼容旧缓存 fav_ids", "utils/store.js",
     "  if (!hasNew) favorites = normalizeIds(safeGet(LEGACY_FAV_KEY));",
     "  if (!hasNew) favorites = [];"),
    ("M19 标题缺省不回退默认值", "utils/normalize.js",
     "  const s = toText(v).trim();\n  return s || DEFAULT_TITLE;",
     "  const s = toText(v).trim();\n  return s;"),
    ("M20 全部已读不同步全局未读", "pages/messages/index.js",
     "        store.setUnread(0);\n",
     ""),
]


def main():
    rows = []
    # 空提交（原始缺陷工程）
    d = fresh_copy("empty")
    r = run_suite(d)
    rows.append(("E0 空提交（原始缺陷代码）", r[0], "0", r[1], r[2], "预期 0"))

    # 参考解
    d = fresh_copy("oracle")
    apply_solution(d)
    r = run_suite(d)
    rows.append(("ORACLE 参考解", r[0], "1", r[1], r[2], "预期 1"))

    # 逐项回退变异
    for i, (name, rel, old, new) in enumerate(MUTANTS, 1):
        d = fresh_copy("mut%02d" % i)
        apply_solution(d)
        fp = os.path.join(d, rel)
        s = open(fp, encoding="utf-8").read()
        if old not in s:
            print("!! mutant pattern not found:", name)
            rows.append((name, None, "0", 0, {}, "PATTERN_NOT_FOUND"))
            continue
        open(fp, "w", encoding="utf-8").write(s.replace(old, new, 1))
        r = run_suite(d)
        rows.append((name, r[0], "0", r[1], r[2], "预期 0"))

    # 第二实现
    if os.path.isdir(ALT_DIR):
        d = fresh_copy("alt")
        apply_solution(d)
        for fn in ALT_FILES:
            shutil.copyfile(os.path.join(ALT_DIR, fn), os.path.join(d, fn))
        r = run_suite(d)
        rows.append(("ALT 第二实现（独立写法）", r[0], "1", r[1], r[2], "预期 1"))

    print("\n=== SELFTEST SUMMARY ===")
    ok = True
    for name, rw, exp, dt, m, note in rows:
        good = str(rw) == exp
        ok = ok and good
        print("%-42s reward=%-4s %s  %5ss  %s" % (name, rw, "PASS" if good else "MISMATCH", dt, m))
        if not good:
            print("   ->", note)
    json.dump(
        [{"name": n, "reward": rw, "expect": e, "seconds": dt, "counts": m} for n, rw, e, dt, m, _ in rows],
        open(os.path.join(HERE, "selftest_result.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("ALL_OK=" + str(ok), "TMP=" + TMP)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
