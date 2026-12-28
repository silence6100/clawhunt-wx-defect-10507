'use strict';
// 编辑页黑盒用例：回填不丢字段、保存载荷正确、防连点、失败复位、非法价格拦截、图片规则一致。
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mini = require('../harness/mini.js');

const WS = mini.resolveWorkspace();
let env;

before(async () => { env = await mini.createEnv(); });
after(async () => { await env.app.close(); });
beforeEach(() => { env.app.reset(); env.wx.__reset(); mini.resetModules(WS); });

function puts() {
  return env.wx.__rec.requests.filter((r) => r.method === 'PUT' && r.path.startsWith('/api/goods/'));
}
function toasts() { return env.wx.__rec.toasts; }
function userNotified() {
  return env.wx.__rec.toasts.length + env.wx.__rec.modals.length > 0;
}
async function openEdit(id) {
  const page = mini.loadPage(WS, 'pages/edit/index.js', { id });
  await mini.waitFor(() => page.data.loaded === true, { label: '编辑页回填完成' });
  return page;
}

test('编辑页回填：标题、描述、价格（两位小数）、图片、分类全部保留', async () => {
  const page = await openEdit('g_003');
  const f = page.data.form;
  assert.equal(f.title, '示例商品 3');
  assert.equal(f.description, '九成新，功能正常，凭学生证可当面交易。编号 3', '描述不得在回填时丢失');
  assert.match(String(f.priceYuan), /^\d+\.\d{2}$/, '价格应展示为两位小数');
  assert.equal(Number(f.priceYuan), 26.11, '2611 分应展示为 26.11 元');
  assert.deepEqual(f.images, ['https://cdn.local/goods/3-1.jpg'], '图片列表不得在回填时丢失');
  assert.equal(f.category, 'life', '分类不得在回填时丢失');
});

test('编辑保存：修改价格后提交，PUT 载荷完整且金额精确', async () => {
  const page = await openEdit('g_005');
  page.onInput(mini.inputEvent('priceYuan', '19.9'));
  page.onInput(mini.inputEvent('title', '示例商品 5（改价）'));
  page.submit();
  await mini.waitFor(() => puts().length >= 1, { label: 'PUT 发出' });
  await mini.waitFor(() => page.data.submitting === false, { label: 'submitting 复位' });

  const list = puts();
  assert.equal(list.length, 1);
  assert.equal(list[0].path, '/api/goods/g_005');
  const b = list[0].body;
  assert.equal(b.title, '示例商品 5（改价）');
  assert.equal(b.priceCents, 1990);
  assert.equal(b.description, '九成新，功能正常，凭学生证可当面交易。编号 5', '未修改的描述必须原样提交');
  assert.deepEqual(b.images, ['https://cdn.local/goods/5-1.jpg'], '未修改的图片必须原样提交');
  assert.equal(b.category, 'digital', '未修改的分类必须原样提交');
  assert.ok(toasts().some((t) => /保存成功/.test(t.title || '')));
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'navigateBack'));
});

test('编辑页连续点击保存只产生一次 PUT', async () => {
  const page = await openEdit('g_002');
  page.onInput(mini.inputEvent('priceYuan', '0.1'));
  page.submit();
  page.submit();
  page.submit();
  await mini.waitFor(() => puts().length >= 1, { label: 'PUT 发出' });
  await mini.waitFor(() => page.data.submitting === false, { label: '复位' });
  await mini.sleep(80);
  assert.equal(puts().length, 1);
  assert.equal(puts()[0].body.priceCents, 10);
});

test('编辑保存失败后复位加载态，可重试成功', async () => {
  env.app.state.failNextUpdate = 1;
  const page = await openEdit('g_004');
  page.submit();
  await mini.waitFor(() => toasts().length > 0 || env.wx.__rec.modals.length > 0, { label: '失败提示' });
  await mini.waitFor(() => page.data.submitting === false, { label: '失败后复位' });
  await mini.sleep(40);
  assert.equal(puts().length, 1);

  page.submit();
  await mini.waitFor(() => puts().length >= 2, { label: '第二次 PUT' });
  await mini.waitFor(() => page.data.submitting === false, { label: '第二次复位' });
  assert.ok(toasts().some((t) => /保存成功/.test(t.title || '')));
});

test('编辑页同样拦截非法价格（不发出 PUT）', async () => {
  const page = await openEdit('g_006');
  page.onInput(mini.inputEvent('priceYuan', '12.345'));
  page.submit();
  await mini.sleep(60);
  assert.equal(puts().length, 0, '三位小数价格不应发出保存请求');
  assert.ok(userNotified());
});

test('编辑页图片规则与发布页一致：单次最多 9 张、重复路径去重、可删除', async () => {
  // 回填后已有 1 张（g_007 的 7-1.jpg），一次再选 12 张 → 只应保留到 9 张
  let page = await openEdit('g_007');
  assert.deepEqual(page.data.form.images, ['https://cdn.local/goods/7-1.jpg']);
  env.wx.__chooseQueue.push({
    tempFiles: Array.from({ length: 12 }, (_, i) => ({ tempFilePath: '/tmp/e' + i + '.png' }))
  });
  page.chooseImages();
  assert.equal(page.data.form.images.length, 9, '总数不得超过 9 张');
  assert.equal(page.data.form.images[0], 'https://cdn.local/goods/7-1.jpg', '已有图片应保留在前');
  assert.equal(page.data.form.images[8], '/tmp/e7.png');
  assert.ok(userNotified(), '超过上限应给出提示');

  // 去重
  env.app.reset();
  env.wx.__reset();
  mini.resetModules(WS);
  page = await openEdit('g_007');
  env.wx.__chooseQueue.push({
    tempFiles: ['/tmp/a.png', '/tmp/a.png', 'https://cdn.local/goods/7-1.jpg'].map((p) => ({ tempFilePath: p }))
  });
  page.chooseImages();
  assert.deepEqual(page.data.form.images, ['https://cdn.local/goods/7-1.jpg', '/tmp/a.png'], '重复路径不应重复加入');

  // 删除
  page.removeImage(mini.datasetEvent({ index: 0 }));
  assert.deepEqual(page.data.form.images, ['/tmp/a.png']);
});
