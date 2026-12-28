'use strict';
// 跨页状态一致性（未读消息）：未读数由消息接口给出；任意页面刷新后需维护 tabBar 徽标；
// 消息页「全部已读 / 单条已读」后，已打开的列表页未读数与徽标必须立即同步。
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mini = require('../harness/mini.js');

const WS = mini.resolveWorkspace();
let env;

before(async () => { env = await mini.createEnv(); });
after(async () => { await env.app.close(); });
beforeEach(() => { env.app.reset(); env.wx.__reset(); mini.resetModules(WS); });

function badges() { return env.wx.__rec.badges; }
function lastBadge() { const b = badges(); return b.length ? b[b.length - 1] : null; }

async function openList() {
  const page = mini.loadPage(WS, 'pages/list/index.js', {});
  if (typeof page.onShow === 'function') page.onShow();
  await mini.waitFor(() => page.data.items.length === 10, { label: '列表首屏加载' });
  return page;
}
async function openMessages() {
  const page = mini.loadPage(WS, 'pages/messages/index.js', {});
  await mini.waitFor(() => page.data.loading === false && page.data.items.length === 8, { label: '消息加载' });
  return page;
}

test('列表页 onLoad/onShow 后：未读数来自消息接口并设置 tabBar 徽标', async () => {
  const list = await openList();
  await mini.waitFor(() => badges().some((b) => b.op === 'set' && b.index === 1 && b.text === '6'), {
    label: '徽标设置为 6'
  });
  await mini.waitFor(() => list.data.unread === 6, { label: '列表页未读数同步为 6' });
  const msgGets = env.wx.__rec.requests.filter((r) => r.method === 'GET' && r.path.split('?')[0] === '/api/messages');
  assert.ok(msgGets.length >= 1, '应调用消息接口获取未读数');
});

test('消息页加载：8 条消息、6 条未读，并设置徽标', async () => {
  const page = await openMessages();
  assert.equal(page.data.unread, 6, '服务端未读数为 6');
  assert.equal(page.data.items.filter((it) => !it.read).length, 6);
  await mini.waitFor(() => badges().some((b) => b.op === 'set' && b.index === 1 && b.text === '6'), {
    label: '徽标设置为 6'
  });
});

test('消息页「全部已读」：消息页与已打开的列表页未读同时归零，徽标移除', async () => {
  const list = await openList();
  const page = await openMessages();
  await mini.waitFor(() => list.data.unread === 6, { label: '列表页未读同步为 6' });
  await mini.waitFor(() => badges().some((b) => b.op === 'set' && b.text === '6'), { label: '徽标 6' });

  await page.markAllRead();
  assert.equal(page.data.unread, 0, '消息页未读应归零');
  assert.ok(page.data.items.every((it) => it.read === true), '全部消息应为已读');
  await mini.waitFor(() => list.data.unread === 0, { label: '列表页未读同步为 0' });
  await mini.waitFor(() => {
    const b = lastBadge();
    return b && b.op === 'remove' && b.index === 1;
  }, { label: '徽标被移除' });
});

test('消息页单条已读：该条变为已读，未读减 1 并同步到列表页与徽标', async () => {
  const list = await openList();
  const page = await openMessages();
  await mini.waitFor(() => list.data.unread === 6, { label: '列表页未读同步为 6' });
  const target = page.data.items.find((it) => !it.read);
  assert.ok(target, '应存在未读消息');

  await page.readOne(mini.datasetEvent({ id: target.id }));
  assert.equal(page.data.unread, 5, '未读数应减为 5');
  const after = page.data.items.find((it) => it.id === target.id);
  assert.equal(after.read, true, '被点击的消息应为已读');
  await mini.waitFor(() => list.data.unread === 5, { label: '列表页未读同步为 5' });
  await mini.waitFor(() => {
    const b = lastBadge();
    return b && b.op === 'set' && b.index === 1 && b.text === '5';
  }, { label: '徽标更新为 5' });
});
