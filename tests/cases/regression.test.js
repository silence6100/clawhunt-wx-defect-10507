'use strict';
// 回归用例：列表分页/下拉刷新、详情页加载与错误态、页面间跳转必须保持原有行为。
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mini = require('../harness/mini.js');

const WS = mini.resolveWorkspace();
let env;

before(async () => { env = await mini.createEnv(); });
after(async () => { await env.app.close(); });
beforeEach(() => { env.app.reset(); env.wx.__reset(); mini.resetModules(WS); });

function goodsGets() {
  return env.wx.__rec.requests.filter((r) => r.method === 'GET' && r.path.split('?')[0].startsWith('/api/goods'));
}
function allGets() {
  return env.wx.__rec.requests.filter((r) => r.method === 'GET');
}

test('列表页：首屏 10 条、触底加载剩余 2 条、到底后不再请求、下拉刷新回到第一页', async () => {
  const page = mini.loadPage(WS, 'pages/list/index.js', {});
  await mini.waitFor(() => page.data.items.length === 10, { label: '首屏加载 10 条' });
  assert.equal(page.data.total, 12);
  assert.equal(page.data.finished, false);

  page.onReachBottom();
  await mini.waitFor(() => page.data.items.length === 12, { label: '加载剩余 2 条' });
  assert.equal(page.data.finished, true);
  assert.equal(page.data.page, 2);
  const requestsAfterSecondPage = goodsGets().length;
  page.onReachBottom();
  await mini.sleep(50);
  assert.equal(goodsGets().length, requestsAfterSecondPage, '已到底不应再发请求');

  page.onPullDownRefresh();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.page === 1, { label: '下拉刷新回到第一页' });
  await mini.waitFor(() => page.data.loading === false, { label: 'loading 复位' });
});

test('详情页：按 id 加载并格式化价格', async () => {
  const page = mini.loadPage(WS, 'pages/detail/index.js', { id: 'g_001' });
  await mini.waitFor(() => page.data.goods !== null, { label: '详情加载' });
  assert.equal(page.data.loading, false);
  assert.equal(page.data.goods.title, '示例商品 1');
  assert.equal(page.data.goods.priceYuan, '15.37');
  assert.equal(page.data.goods.id, 'g_001');
});

test('详情页：缺少 id 时给出错误态且不发请求', async () => {
  const page = mini.loadPage(WS, 'pages/detail/index.js', {});
  assert.ok(page.data.error);
  assert.equal(page.data.loading, false);
  assert.equal(allGets().length, 0);
});

test('页面跳转：列表进详情、列表进发布页、详情进编辑页的 URL 保持契约', async () => {
  const list = mini.loadPage(WS, 'pages/list/index.js', {});
  await mini.waitFor(() => list.data.items.length === 10, { label: '列表加载' });
  list.goDetail(mini.datasetEvent({ id: 'g_004' }));
  list.goPublish();

  const navs = env.wx.__rec.navigations;
  assert.ok(navs.some((n) => n.type === 'navigateTo' && n.url === '/pages/detail/index?id=g_004'), '列表应跳转详情页');
  assert.ok(navs.some((n) => n.type === 'navigateTo' && n.url === '/pages/publish/index'), '列表应能进入发布页');

  const detail = mini.loadPage(WS, 'pages/detail/index.js', { id: 'g_004' });
  await mini.waitFor(() => detail.data.goods !== null, { label: '详情加载' });
  detail.goEdit();
  assert.ok(
    env.wx.__rec.navigations.some((n) => n.type === 'navigateTo' && n.url === '/pages/edit/index?id=g_004'),
    '详情页应能带着商品 id 进入编辑页'
  );
});
