'use strict';
// 兼容旧数据（旧缓存）：旧版本把收藏写在 storage 的 fav_ids 键下（逗号分隔字符串 / 对象数组 / id 映射），
// 新版本使用 campus_market_state_v2；升级后必须能读出旧收藏，遇到损坏数据不得崩溃。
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

test('旧缓存 fav_ids 为逗号分隔字符串：升级后收藏全部可读', async () => {
  env.wx.setStorageSync('fav_ids', 'g_004, g_008');
  const list = await openList();
  assert.equal(list.data.favCount, 2, '旧缓存中的 2 个收藏应被读出');
  assert.equal(findItem(list, 'g_004').favorited, true);
  assert.equal(findItem(list, 'g_008').favorited, true);
  assert.equal(findItem(list, 'g_005').favorited, false);

  const detail = await openDetail('g_004');
  assert.equal(detail.data.favorited, true, '详情页应识别旧缓存里的收藏');
});

test('旧缓存 fav_ids 为对象数组 [{id}]：升级后收藏可读', async () => {
  env.wx.setStorageSync('fav_ids', [{ id: 'g_006' }, { id: 'g_009' }]);
  const list = await openList();
  assert.equal(list.data.favCount, 2);
  assert.equal(findItem(list, 'g_006').favorited, true);
  assert.equal(findItem(list, 'g_009').favorited, true);
});

test('新键内容损坏（非 JSON 字符串）：降级为空收藏，页面不崩溃', async () => {
  env.wx.setStorageSync('campus_market_state_v2', '{not-valid-json');
  const list = await openList();
  assert.equal(list.data.items.length, 10, '列表应正常渲染');
  assert.equal(list.data.favCount, 0, '损坏数据按空收藏处理');
  assert.equal(findItem(list, 'g_004').favorited, false);

  const detail = await openDetail('g_004');
  assert.equal(detail.data.loading, false);
  assert.equal(detail.data.favorited, false);
});

test('旧缓存 + 新收藏合并：切换后旧收藏保留并升级写入新结构', async () => {
  env.wx.setStorageSync('fav_ids', 'g_004,g_008');
  const detail = await openDetail('g_010');
  assert.equal(detail.data.favorited, false);
  detail.toggleFavorite();
  assert.equal(detail.data.favorited, true);

  mini.resetModules(WS);
  const list = await openList();
  assert.equal(list.data.favCount, 3, '旧收藏 2 个 + 新收藏 1 个 = 3');
  assert.equal(findItem(list, 'g_004').favorited, true);
  assert.equal(findItem(list, 'g_008').favorited, true);
  assert.equal(findItem(list, 'g_010').favorited, true);

  const raw = env.wx.getStorageSync('campus_market_state_v2');
  assert.ok(raw && Array.isArray(raw.favorites), '应以新结构持久化');
  assert.equal(raw.favorites.length, 3);
});
