'use strict';
// 兼容旧数据（商品记录字段缺省/类型不规范）：列表、详情、编辑页均需降级渲染，不得崩溃或展示 NaN/undefined。
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mini = require('../harness/mini.js');

const WS = mini.resolveWorkspace();
let env;

before(async () => { env = await mini.createEnv(); });
after(async () => { await env.app.close(); });
beforeEach(() => { env.app.reset(); env.wx.__reset(); mini.resetModules(WS); });

// 旧数据 1：只有 id 与字符串金额，其余字段全部缺省
const OLD_A = { id: 'g_900', priceCents: '2611' };
// 旧数据 2：字段存在但为 null
const OLD_B = { id: 'g_901', title: '旧数据商品', priceCents: null, description: null, images: null, category: null };

function seedOld() {
  env.app.state.goods.push(Object.assign({}, OLD_A));
  env.app.state.goods.push(Object.assign({}, OLD_B));
}
function findItem(page, id) {
  return page.data.items.find((it) => it.id === id);
}
async function openList() {
  const page = mini.loadPage(WS, 'pages/list/index.js', {});
  await mini.waitFor(() => page.data.items.length === 10, { label: '列表首屏加载' });
  return page;
}

test('列表页：字段缺省的商品正常渲染，标题降级为「未命名商品」', async () => {
  seedOld();
  const list = await openList();
  assert.equal(list.data.items.length, 10, '含旧数据的列表应正常加载');
  const a = findItem(list, 'g_900');
  assert.ok(a, '旧数据 g_900 应出现在列表中');
  assert.equal(a.title, '未命名商品', '缺省标题降级为「未命名商品」');
  assert.ok(Array.isArray(a.images), 'images 应为数组');

  const b = findItem(list, 'g_901');
  assert.ok(b, '旧数据 g_901 应出现在列表中');
  assert.equal(b.title, '旧数据商品');
  assert.ok(Array.isArray(b.images), 'images 为 null 时应降级为数组');
});

test('详情页：缺省字段降级（标题、描述、图片、分类），金额为字符串时可正确展示', async () => {
  seedOld();
  const page = mini.loadPage(WS, 'pages/detail/index.js', { id: 'g_900' });
  await mini.waitFor(() => page.data.loading === false && !!page.data.goods, { label: '详情加载' });
  const g = page.data.goods;
  assert.equal(g.title, '未命名商品');
  assert.equal(g.description, '');
  assert.deepEqual(g.images, []);
  assert.equal(g.category, 'book');
  assert.equal(g.priceYuan, '26.11', '字符串 "2611" 分应展示为 26.11 元');
});

test('详情页：priceCents 为 null 时金额展示为 0.00，不出现 NaN', async () => {
  seedOld();
  const page = mini.loadPage(WS, 'pages/detail/index.js', { id: 'g_901' });
  await mini.waitFor(() => page.data.loading === false && !!page.data.goods, { label: '详情加载' });
  const g = page.data.goods;
  assert.equal(g.title, '旧数据商品');
  assert.equal(g.priceYuan, '0.00');
  assert.equal(g.description, '');
  assert.deepEqual(g.images, []);
  assert.equal(g.category, 'book');
});

test('编辑页：旧数据回填使用降级默认值，可直接保存不丢字段', async () => {
  seedOld();
  const pageA = mini.loadPage(WS, 'pages/edit/index.js', { id: 'g_900' });
  await mini.waitFor(() => pageA.data.loaded === true, { label: '编辑页回填 g_900' });
  const f = pageA.data.form;
  assert.equal(f.title, '未命名商品');
  assert.equal(f.description, '');
  assert.deepEqual(f.images, []);
  assert.equal(f.category, 'book');
  assert.equal(f.priceYuan, '26.11');

  mini.resetModules(WS);
  const pageB = mini.loadPage(WS, 'pages/edit/index.js', { id: 'g_901' });
  await mini.waitFor(() => pageB.data.loaded === true, { label: '编辑页回填 g_901' });
  assert.equal(pageB.data.form.title, '旧数据商品');
  assert.equal(pageB.data.form.description, '');
  assert.deepEqual(pageB.data.form.images, []);
  assert.equal(pageB.data.form.category, 'book');
  assert.equal(pageB.data.form.priceYuan, '0.00');
});

test('编辑页：旧数据（缺省字段）回填后可直接保存，PUT 载荷完整且金额精确', async () => {
  seedOld();
  const page = mini.loadPage(WS, 'pages/edit/index.js', { id: 'g_900' });
  await mini.waitFor(() => page.data.loaded === true, { label: '编辑页回填 g_900' });
  page.submit();
  await mini.waitFor(() => page.data.submitting === false, { label: '保存结束' });
  await mini.sleep(40);
  const puts = env.wx.__rec.requests.filter((r) => r.method === 'PUT' && r.path.startsWith('/api/goods/'));
  assert.equal(puts.length, 1, '降级回填后的旧数据应可正常保存');
  assert.equal(puts[0].path, '/api/goods/g_900');
  assert.equal(puts[0].body.title, '未命名商品');
  assert.equal(puts[0].body.description, '');
  assert.equal(puts[0].body.priceCents, 2611);
  assert.deepEqual(puts[0].body.images, []);
  assert.equal(puts[0].body.category, 'book');
});
