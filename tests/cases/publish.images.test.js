'use strict';
// 发布页黑盒用例（图片列表）：上限 9 张、去重、超限提示、删除。
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mini = require('../harness/mini.js');

const WS = mini.resolveWorkspace();
let env;

before(async () => { env = await mini.createEnv(); });
after(async () => { await env.app.close(); });
beforeEach(() => { env.app.reset(); env.wx.__reset(); mini.resetModules(WS); });

function openPublish() { return mini.loadPage(WS, 'pages/publish/index.js', {}); }
function userNotified() {
  return env.wx.__rec.toasts.length + env.wx.__rec.modals.length > 0;
}
function images(n, prefix) {
  return Array.from({ length: n }, (_, i) => ({ tempFilePath: '/' + (prefix || 'tmp') + '/img' + i + '.png' }));
}

test('一次选择超过 9 张：只保留前 9 张并给出提示', () => {
  const page = openPublish();
  env.wx.__chooseQueue.push({ tempFiles: images(12, 'tmp') });
  page.chooseImages();
  assert.deepEqual(
    page.data.form.images,
    Array.from({ length: 9 }, (_, i) => '/tmp/img' + i + '.png'),
    '超过 9 张应只保留前 9 张'
  );
  assert.ok(userNotified(), '超过上限应给出提示');
});

test('同一路径在同次与跨次选择中都只保留一次', () => {
  const page = openPublish();
  env.wx.__chooseQueue.push({
    tempFiles: ['/tmp/a.png', '/tmp/b.png', '/tmp/a.png'].map((p) => ({ tempFilePath: p }))
  });
  page.chooseImages();
  assert.deepEqual(page.data.form.images, ['/tmp/a.png', '/tmp/b.png'], '同一次选择中重复路径只保留一次');

  env.wx.__chooseQueue.push({
    tempFiles: ['/tmp/b.png', '/tmp/c.png'].map((p) => ({ tempFilePath: p }))
  });
  page.chooseImages();
  assert.deepEqual(page.data.form.images, ['/tmp/a.png', '/tmp/b.png', '/tmp/c.png'], '跨次选择重复路径也不应重复加入');
});

test('已有 8 张再选 3 张：按顺序补足到 9 张', () => {
  const page = openPublish();
  env.wx.__chooseQueue.push({ tempFiles: images(8, 'e') });
  page.chooseImages();
  env.wx.__chooseQueue.push({
    tempFiles: ['/tmp/n1.png', '/tmp/n2.png', '/tmp/n3.png'].map((p) => ({ tempFilePath: p }))
  });
  page.chooseImages();
  assert.equal(page.data.form.images.length, 9, '总数不得超过 9 张');
  assert.equal(page.data.form.images[8], '/tmp/n1.png', '应按顺序补足到 9 张');
  assert.ok(userNotified(), '超出部分被丢弃时应给出提示');
});

test('已有 9 张时再选图片：提示且不新增', () => {
  const page = openPublish();
  env.wx.__chooseQueue.push({ tempFiles: images(9, 'f') });
  page.chooseImages();
  const before = page.data.form.images.slice();
  env.wx.__reset();
  env.wx.__chooseQueue.push({ tempFiles: images(2, 'x') });
  page.chooseImages();
  assert.deepEqual(page.data.form.images, before, '已满 9 张不应新增');
  assert.ok(userNotified(), '已满时应给出提示');
});

test('删除图片：按下标删除后其余顺序不变', () => {
  const page = openPublish();
  env.wx.__chooseQueue.push({ tempFiles: images(4, 'd') });
  page.chooseImages();
  page.removeImage(mini.datasetEvent({ index: 1 }));
  assert.deepEqual(
    page.data.form.images,
    ['/d/img0.png', '/d/img2.png', '/d/img3.png'],
    '删除第 2 张后其余顺序不变'
  );
});
