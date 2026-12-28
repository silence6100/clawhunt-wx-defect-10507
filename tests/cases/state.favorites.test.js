'use strict';
// 跨页状态一致性（收藏）：详情页切换收藏后，已打开的列表页实例必须立即同步收藏标记与收藏数；
// 状态需持久化，重新打开的页面保持一致。
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mini = require('../harness/mini.js');

const WS = mini.resolveWorkspace();
let env;

before(async () => { env = await mini.createEnv(); });
after(async () => { await env.app.close(); });
beforeEach(() => { env.app.reset(); env.wx.__reset(); mini.resetModules(WS); });

function findItem(page, id) {
  return page.data.items.find((it) => it.id === id);
}
async function openList() {
  const page = mini.loadPage(WS, 'pages/list/index.js', {});
  if (typeof page.onShow === 'function') page.onShow();
  await mini.waitFor(() => page.data.items.length === 10, { label: '列表首屏加载' });
  await mini.waitFor(() => env.wx.__rec.badges.length > 0, { label: '未读状态初始化' }).catch(() => {});
  return page;
}
async function openDetail(id) {
  const page = mini.loadPage(WS, 'pages/detail/index.js', { id });
  await mini.waitFor(() => page.data.loading === false && !!page.data.goods, { label: '详情加载' });
  return page;
}

test('详情页收藏后：已打开的列表页立即同步该商品的收藏标记与收藏数', async () => {
  const list = await openList();
  assert.equal(findItem(list, 'g_004').favorited, false, '初始未收藏');
  assert.equal(list.data.favCount, 0);

  const detail = await openDetail('g_004');
  assert.equal(detail.data.favorited, false);
  detail.toggleFavorite();

  assert.equal(detail.data.favorited, true, '详情页应切换为已收藏');
  assert.ok(env.wx.__rec.toasts.some((t) => /收藏/.test(t.title || '')), '应给出收藏提示');
  await mini.waitFor(() => findItem(list, 'g_004').favorited === true, { label: '列表页收藏标记同步' });
  assert.equal(list.data.favCount, 1, '列表页收藏数应同步为 1');
  assert.equal(findItem(list, 'g_005').favorited, false, '其它商品不应被标记');
});

test('详情页取消收藏后：列表页同步清除标记与计数', async () => {
  const list = await openList();
  const detail = await openDetail('g_004');
  detail.toggleFavorite();
  await mini.waitFor(() => findItem(list, 'g_004').favorited === true, { label: '列表页收藏标记同步' });

  detail.toggleFavorite();
  assert.equal(detail.data.favorited, false, '详情页应切换为未收藏');
  await mini.waitFor(() => findItem(list, 'g_004').favorited === false, { label: '列表页取消收藏同步' });
  assert.equal(list.data.favCount, 0);
});

test('收藏状态持久化：重新打开的列表页与详情页仍保持一致', async () => {
  const detail = await openDetail('g_007');
  detail.toggleFavorite();
  assert.equal(detail.data.favorited, true);

  mini.resetModules(WS);
  const list = await openList();
  assert.equal(findItem(list, 'g_007').favorited, true, '重新打开的列表页应保留收藏');
  assert.equal(list.data.favCount, 1);

  const detail2 = await openDetail('g_007');
  assert.equal(detail2.data.favorited, true, '重新打开的详情页应保留收藏');
});

test('多件商品收藏：列表页收藏数与各卡片标记均一致', async () => {
  const list = await openList();
  const d1 = await openDetail('g_004');
  d1.toggleFavorite();
  const d8 = await openDetail('g_010');
  d8.toggleFavorite();
  await mini.waitFor(() => list.data.favCount === 2, { label: '列表页收藏数同步为 2' });
  assert.equal(findItem(list, 'g_004').favorited, true);
  assert.equal(findItem(list, 'g_010').favorited, true);
  assert.equal(findItem(list, 'g_005').favorited, false);
});
