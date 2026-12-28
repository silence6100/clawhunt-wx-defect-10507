'use strict';
// 发布页黑盒用例（提交与加载态）：防连点、失败复位、成功态。
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mini = require('../harness/mini.js');

const WS = mini.resolveWorkspace();
let env;

before(async () => { env = await mini.createEnv(); });
after(async () => { await env.app.close(); });
beforeEach(() => { env.app.reset(); env.wx.__reset(); mini.resetModules(WS); });

const VALID = { title: '二手机械键盘 87 键', description: '九成新，功能正常，可当面交易', priceYuan: '19.9' };

function openPublish() { return mini.loadPage(WS, 'pages/publish/index.js', {}); }
function fill(page, values) {
  for (const k of Object.keys(values)) page.onInput(mini.inputEvent(k, values[k]));
}
function posts() {
  return env.wx.__rec.requests.filter((r) => r.method === 'POST' && r.path.split('?')[0] === '/api/goods');
}
function toasts() { return env.wx.__rec.toasts; }

test('连续点击发布按钮只产生一次请求', async () => {
  const page = openPublish();
  fill(page, VALID);
  page.submit();
  page.submit();
  page.submit();
  await mini.waitFor(() => posts().length >= 1, { label: 'POST 发出' });
  await mini.waitFor(() => page.data.submitting === false, { label: 'submitting 复位' });
  await mini.sleep(80);
  assert.equal(posts().length, 1, '连点 3 次只应发出 1 次发布请求');
  assert.equal(env.app.state.goods.length, 13, '服务端只应新增 1 件商品');
});

test('发布失败后复位加载态并提示，可再次提交且第二次成功', async () => {
  env.app.state.failNextCreate = 1;
  const page = openPublish();
  fill(page, VALID);
  page.submit();
  await mini.waitFor(() => toasts().length > 0 || env.wx.__rec.modals.length > 0, { label: '失败提示' });
  await mini.waitFor(() => page.data.submitting === false, { label: '失败后 submitting 复位' });
  await mini.sleep(40);
  assert.equal(posts().length, 1);
  assert.ok(!env.wx.__rec.navigations.some((n) => n.type === 'navigateBack'), '失败不应返回上一页');

  page.submit();
  await mini.waitFor(() => posts().length >= 2, { label: '第二次 POST' });
  await mini.waitFor(() => page.data.submitting === false, { label: '第二次后复位' });
  assert.ok(toasts().some((t) => /成功/.test(t.title || '')), '第二次应发布成功');
  assert.equal(page.data.submitting, false);
  assert.equal(env.app.state.goods.length, 13, '最终只应落库 1 件新商品');
});

test('发布成功：submitting 复位、提示成功并返回上一页', async () => {
  const page = openPublish();
  fill(page, VALID);
  page.submit();
  await mini.waitFor(() => posts().length >= 1, { label: 'POST 发出' });
  await mini.waitFor(() => page.data.submitting === false, { label: 'submitting 复位' });
  await mini.sleep(40);
  assert.equal(page.data.submitting, false);
  assert.ok(toasts().some((t) => /成功/.test(t.title || '')), '应提示成功');
  const backs = env.wx.__rec.navigations.filter((n) => n.type === 'navigateBack');
  assert.equal(backs.length, 1, '成功后应返回上一页且只返回一次');
  assert.equal(env.app.state.goods.length, 13);
});
