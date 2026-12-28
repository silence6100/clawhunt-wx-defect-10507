'use strict';
// 幂等与安全重放：发布请求必须携带 clientRequestId；失败/超时重试复用同一个 key，
// 服务端据此去重，不会重复写入；表单内容变化或成功后再次发布则使用新 key。
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mini = require('../harness/mini.js');

const WS = mini.resolveWorkspace();
let env;

before(async () => { env = await mini.createEnv(); });
after(async () => { await env.app.close(); });
beforeEach(() => { env.app.reset(); env.wx.__reset(); mini.resetModules(WS); });

const VALID = { title: '二手机械键盘 87 键', description: '九成新，功能正常，可当面交易', priceYuan: '19.9' };
const KEY_RE = /^[A-Za-z0-9_-]{8,64}$/;

function openPublish() { return mini.loadPage(WS, 'pages/publish/index.js', {}); }
function fill(page, values) {
  for (const k of Object.keys(values)) page.onInput(mini.inputEvent(k, values[k]));
}
function posts() {
  return env.wx.__rec.requests.filter((r) => r.method === 'POST' && r.path.split('?')[0] === '/api/goods');
}
function toasts() { return env.wx.__rec.toasts; }
async function waitFail(page) {
  await mini.waitFor(() => toasts().length + env.wx.__rec.modals.length > 0, { label: '失败提示' });
  await mini.waitFor(() => page.data.submitting === false, { label: '失败后 submitting 复位' });
}
async function waitSuccess(page, n) {
  await mini.waitFor(() => posts().length >= n, { label: '第 ' + n + ' 次 POST 发出' });
  await mini.waitFor(() => page.data.submitting === false, { label: 'submitting 复位' });
  await mini.waitFor(() => toasts().some((t) => /成功/.test(t.title || '')), { label: '成功提示' });
}

test('发布请求体携带合法 clientRequestId（8–64 位字母数字下划线连字符）', async () => {
  const page = openPublish();
  fill(page, VALID);
  page.submit();
  await waitSuccess(page, 1);
  const body = posts()[0].body;
  assert.equal(typeof body.clientRequestId, 'string', '请求体必须带字符串 clientRequestId');
  assert.match(body.clientRequestId, KEY_RE, 'clientRequestId 需为 8–64 位字母/数字/下划线/连字符');
});

test('服务端已落库但响应失败（超时）时重试：复用同一 key，只新增 1 件商品', async () => {
  env.app.state.createThenFail = 1;
  const page = openPublish();
  fill(page, VALID);
  page.submit();
  await waitFail(page);
  assert.equal(env.app.state.goods.length, 13, '第一次请求服务端其实已落库 1 件');

  page.submit();
  await waitSuccess(page, 2);
  await mini.sleep(40);

  const list = posts();
  assert.equal(list.length, 2, '客户端共发出 2 次 POST（一次失败重试）');
  assert.match(list[0].body.clientRequestId, KEY_RE);
  assert.equal(list[1].body.clientRequestId, list[0].body.clientRequestId, '重试必须复用同一个 clientRequestId');
  assert.equal(env.app.state.goods.length, 13, '重试不得重复写入：服务端最终仍只有 13 件商品');
  assert.equal(env.app.state.idem[list[0].body.clientRequestId], 'g_100', '服务端按 key 去重后返回同一商品 id');
});

test('重试时表单内容发生变化：使用新 key，允许创建另一件商品', async () => {
  env.app.state.createThenFail = 1;
  const page = openPublish();
  fill(page, VALID);
  page.submit();
  await waitFail(page);
  assert.equal(env.app.state.goods.length, 13);

  page.onInput(mini.inputEvent('priceYuan', '20.5'));
  page.submit();
  await waitSuccess(page, 2);
  await mini.sleep(40);

  const list = posts();
  assert.equal(list.length, 2);
  assert.notEqual(list[1].body.clientRequestId, list[0].body.clientRequestId, '内容变化后必须是新的 clientRequestId');
  assert.equal(list[1].body.priceCents, 2050);
  assert.equal(env.app.state.goods.length, 14, '新内容应作为新商品落库（共 2 次新增）');
  assert.equal(env.app.state.idem[list[1].body.clientRequestId], 'g_101');
});

test('一次发布成功后再次发布相同内容：使用新 key，不被误判为重复请求', async () => {
  let page = openPublish();
  fill(page, VALID);
  page.submit();
  await waitSuccess(page, 1);
  assert.equal(env.app.state.goods.length, 13);

  page = openPublish();
  fill(page, VALID);
  page.submit();
  await waitSuccess(page, 2);
  await mini.sleep(40);

  const list = posts();
  assert.equal(list.length, 2);
  assert.match(list[1].body.clientRequestId, KEY_RE);
  assert.notEqual(list[1].body.clientRequestId, list[0].body.clientRequestId, '成功后的下一次发布必须用新 key');
  assert.equal(env.app.state.goods.length, 14, '相同内容再次发布应新建一件商品');
});
