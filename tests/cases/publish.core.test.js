'use strict';
// 发布页黑盒用例（核心）：全部通过公开事件（onInput/selectCategory/chooseImages/removeImage/submit）驱动，
// 断言页面 data、wx.* 调用与 mock 服务收到的 HTTP 请求；不读任何内部函数名或源码结构。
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
function userNotified() {
  return env.wx.__rec.toasts.length + env.wx.__rec.modals.length > 0;
}
async function submitAndWait(page) {
  page.submit();
  await mini.waitFor(() => posts().length >= 1, { label: 'POST /api/goods 发出' });
  await mini.waitFor(() => page.data.submitting === false, { label: 'submitting 复位' });
}

test('正常发布：只发一次 POST，金额转分正确，成功后复位加载态并返回', async () => {
  const page = openPublish();
  fill(page, VALID);
  page.submit();
  await mini.waitFor(() => posts().length >= 1, { label: 'POST 发出' });
  await mini.waitFor(() => page.data.submitting === false, { label: 'submitting 复位' });
  await mini.sleep(40);

  const list = posts();
  assert.equal(list.length, 1, '应当只发出 1 次发布请求');
  const body = list[0].body;
  assert.equal(body.title, VALID.title);
  assert.equal(body.description, VALID.description);
  assert.equal(body.priceCents, 1990, '19.9 元应转为 1990 分');
  assert.equal(body.category, 'book');
  assert.ok(Array.isArray(body.images));
  assert.ok(env.wx.__rec.toasts.some((t) => /成功/.test(t.title || '')), '应提示发布成功');
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'navigateBack'), '成功后应返回上一页');
  assert.equal(page.data.submitting, false);
});

test('价格精度：各类小数输入的元→分换算必须是精确整数', async () => {
  const cases = [
    ['0.1', 10],
    ['0.07', 7],
    ['1.1', 110],
    ['19.9', 1990],
    ['19.99', 1999],
    ['100.01', 10001],
    ['1234.56', 123456],
    ['99999.99', 9999999]
  ];
  for (const [input, expected] of cases) {
    env.app.reset();
    env.wx.__reset();
    const page = openPublish();
    fill(page, Object.assign({}, VALID, { priceYuan: input }));
    await submitAndWait(page);
    const list = posts();
    assert.equal(list.length, 1, '价格 ' + input + ' 应能提交');
    assert.equal(list[0].body.priceCents, expected, '价格 ' + input + ' 元应转为 ' + expected + ' 分');
    assert.ok(Number.isInteger(list[0].body.priceCents), '分必须是整数');
  }
});

test('非法输入在客户端拦截：不发请求、给出提示、不进入提交态', async () => {
  const bad = [
    { field: 'title', value: '   ', why: '空白标题' },
    { field: 'title', value: 'a'.repeat(41), why: '标题超过 40 字' },
    { field: 'description', value: 'b'.repeat(501), why: '描述超过 500 字' },
    { field: 'priceYuan', value: '', why: '价格为空' },
    { field: 'priceYuan', value: '0', why: '价格为 0' },
    { field: 'priceYuan', value: '-5', why: '价格为负' },
    { field: 'priceYuan', value: 'abc', why: '价格非数字' },
    { field: 'priceYuan', value: '12.345', why: '价格超过两位小数' },
    { field: 'priceYuan', value: '100000', why: '价格超过上限 99999.99' }
  ];
  for (const c of bad) {
    env.app.reset();
    env.wx.__reset();
    const page = openPublish();
    fill(page, Object.assign({}, VALID, { [c.field]: c.value }));
    page.submit();
    await mini.sleep(60);
    assert.equal(posts().length, 0, c.why + ' 不应发出发布请求');
    assert.ok(userNotified(), c.why + ' 应给出用户提示');
    assert.notEqual(page.data.submitting, true, c.why + ' 不应进入提交态');
  }
});

test('合法边界值可通过：标题 40 字、描述 500 字、价格 0.01 与 99999.99、描述可为空', async () => {
  const cases = [
    { title: 'a'.repeat(40), description: 'b'.repeat(500), priceYuan: '0.01', cents: 1 },
    { title: '正常标题', description: 'b'.repeat(500), priceYuan: '99999.99', cents: 9999999 },
    { title: '正常标题', description: '', priceYuan: '1', cents: 100 }
  ];
  for (const c of cases) {
    env.app.reset();
    env.wx.__reset();
    const page = openPublish();
    fill(page, { title: c.title, description: c.description, priceYuan: c.priceYuan });
    await submitAndWait(page);
    assert.equal(posts().length, 1, '合法边界应能提交: ' + JSON.stringify({ p: c.priceYuan, t: c.title.length }));
    assert.equal(posts()[0].body.priceCents, c.cents);
  }
});

test('标题与描述按去首尾空白后的值校验并提交', async () => {
  const page = openPublish();
  fill(page, { title: '  二手显示器  ', description: '  成色很好  ', priceYuan: ' 88.80 ' });
  await submitAndWait(page);
  const body = posts()[0].body;
  assert.equal(body.title, '二手显示器');
  assert.equal(body.description, '成色很好');
  assert.equal(body.priceCents, 8880);
});

test('选择分类后提交：category 使用所选分类', async () => {
  const page = openPublish();
  fill(page, VALID);
  page.selectCategory(mini.datasetEvent({ category: 'digital' }));
  await submitAndWait(page);
  assert.equal(posts()[0].body.category, 'digital');
  assert.ok(env.wx.__rec.toasts.some((t) => /成功/.test(t.title || '')));
});
