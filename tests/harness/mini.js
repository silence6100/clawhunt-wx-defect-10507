// 小程序页面运行时的最小复刻：Page()/App() 注册、setData（支持路径写法）、wx.* 桩、getApp()。
// 仅用 Node 内置模块；wx.request 真实打到本地 mock 服务（127.0.0.1 随机端口）。
// 模块实例在同一测试内跨页面共享（与真实小程序一致：utils/store.js 之类的模块单例在进程内只加载一次），
// 用例在 beforeEach 里调用 resetModules() 清理模块缓存与 App 实例。
'use strict';
const path = require('path');
const fs = require('fs');
const http = require('http');

function deepClone(v) {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
}

function setByPath(target, keyPath, value) {
  // 支持 'form.title' 与 'items[1].read' 两种路径写法
  const parts = String(keyPath).replace(/\[(\d+)\]/g, '.$1').split('.').filter((s) => s !== '');
  let cur = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (cur[p] === undefined || cur[p] === null || typeof cur[p] !== 'object') {
      cur[p] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    }
    cur = cur[p];
  }
  cur[parts[parts.length - 1]] = value;
}

function makeWx(port) {
  const rec = { requests: [], toasts: [], modals: [], navigations: [], storageOps: [], chooseCalls: 0, badges: [] };
  const chooseQueue = [];
  const storage = {};

  const wx = {
    __rec: rec,
    __chooseQueue: chooseQueue,
    __onChooseMedia: null,
    __reset() {
      rec.requests.length = 0;
      rec.toasts.length = 0;
      rec.modals.length = 0;
      rec.navigations.length = 0;
      rec.storageOps.length = 0;
      rec.badges.length = 0;
      rec.chooseCalls = 0;
      chooseQueue.length = 0;
      wx.__onChooseMedia = null;
      for (const k of Object.keys(storage)) delete storage[k];
    },
    request(opts) {
      const method = (opts.method || 'GET').toUpperCase();
      let u;
      try { u = new URL(opts.url); } catch (e) { u = new URL('http://127.0.0.1' + opts.url); }
      const bodyText = (method === 'GET' || method === 'HEAD' || opts.data === undefined) ? null : JSON.stringify(opts.data);
      rec.requests.push({ method, path: u.pathname + u.search, body: opts.data === undefined ? undefined : deepClone(opts.data) });
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path: u.pathname + u.search,
          method,
          headers: { 'content-type': 'application/json', 'content-length': bodyText ? Buffer.byteLength(bodyText) : 0 }
        },
        (res) => {
          let raw = '';
          res.on('data', (c) => { raw += c; });
          res.on('end', () => {
            let parsed = raw;
            try { parsed = JSON.parse(raw); } catch (e) { /* keep raw */ }
            if (opts.success) opts.success({ statusCode: res.statusCode, data: parsed, header: res.headers });
          });
        }
      );
      req.on('error', (err) => { if (opts.fail) opts.fail(err); });
      if (bodyText) req.write(bodyText);
      req.end();
      return { abort() {} };
    },
    showToast(opts) { rec.toasts.push({ title: (opts || {}).title, icon: (opts || {}).icon }); },
    hideToast() {},
    showLoading() {},
    hideLoading() {},
    navigateTo(o) { rec.navigations.push({ type: 'navigateTo', url: o && o.url }); },
    redirectTo(o) { rec.navigations.push({ type: 'redirectTo', url: o && o.url }); },
    navigateBack(o) { rec.navigations.push({ type: 'navigateBack', delta: (o && o.delta) || 1 }); },
    switchTab(o) { rec.navigations.push({ type: 'switchTab', url: o && o.url }); },
    stopPullDownRefresh() { rec.navigations.push({ type: 'stopPullDownRefresh' }); },
    setNavigationBarTitle() {},
    setTabBarBadge(o) { rec.badges.push({ op: 'set', index: o && o.index, text: o && o.text }); },
    removeTabBarBadge(o) { rec.badges.push({ op: 'remove', index: o && o.index }); },
    chooseMedia(opts) {
      rec.chooseCalls += 1;
      let res;
      if (wx.__onChooseMedia) res = wx.__onChooseMedia(opts);
      else res = chooseQueue.shift();
      if (res && res.__fail) { if (opts && opts.fail) opts.fail(res); return; }
      if (opts && opts.success) opts.success(res || { tempFiles: [], errMsg: 'chooseMedia:ok' });
    },
    getStorageSync(k) { rec.storageOps.push({ op: 'get', key: k }); return storage[k]; },
    setStorageSync(k, v) { rec.storageOps.push({ op: 'set', key: k }); storage[k] = v; },
    removeStorageSync(k) { delete storage[k]; },
    showModal(o) {
      rec.modals.push({ title: (o || {}).title, content: (o || {}).content });
      if (o && o.success) o.success({ confirm: true, cancel: false });
    }
  };
  return wx;
}

function clearModuleCache(workspace) {
  const root = path.resolve(workspace);
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;
  for (const k of Object.keys(require.cache)) {
    if (k.startsWith(prefix)) delete require.cache[k];
  }
}

// 清空工程模块缓存与 App 实例（每个用例开始前调用）
function resetModules(workspace) {
  const root = path.resolve(workspace);
  clearModuleCache(root);
  delete global.getApp;
  const appFile = path.join(root, 'app.js');
  let def = null;
  const prevApp = global.App;
  global.App = (d) => { def = d; };
  try {
    if (fs.existsSync(appFile)) {
      require(appFile);
    }
  } finally {
    global.App = prevApp;
  }
  const inst = Object.assign({}, def || {});
  inst.globalData = deepClone((def && def.globalData) || {});
  if (typeof inst.onLaunch === 'function') {
    try { inst.onLaunch.call(inst, {}); } catch (e) { /* ignore */ }
  }
  global.getApp = () => inst;
  return inst;
}

// 加载页面模块并实例化：返回 { data, ...methods }。global.wx 必须已就绪。
function loadPage(workspace, rel, query) {
  const abs = path.join(workspace, rel);
  let def = null;
  const prevPage = global.Page;
  const prevApp = global.App;
  global.Page = (d) => { def = d; };
  global.App = () => {};
  try {
    delete require.cache[abs];
    require(abs);
  } finally {
    global.Page = prevPage;
    global.App = prevApp;
  }
  if (!def) throw new Error('Page() was not called by ' + rel);
  const inst = { data: deepClone(def.data || {}), __def: def };
  for (const k of Object.keys(def)) {
    if (k === 'data') continue;
    inst[k] = typeof def[k] === 'function' ? def[k].bind(inst) : deepClone(def[k]);
  }
  inst.setData = function setData(patch) {
    for (const key of Object.keys(patch || {})) setByPath(inst.data, key, deepClone(patch[key]));
  };
  if (query !== undefined && typeof inst.onLoad === 'function') {
    const r = inst.onLoad(query);
    inst.__onLoadResult = r;
  }
  return inst;
}

// 事件对象构造
function inputEvent(field, value) {
  return { currentTarget: { dataset: { field } }, detail: { value } };
}
function datasetEvent(dataset, detail) {
  return { currentTarget: { dataset: dataset || {} }, detail: detail || {} };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(predicate, opts) {
  const timeout = (opts && opts.timeout) || 1500;
  const step = (opts && opts.step) || 5;
  const label = (opts && opts.label) || 'condition';
  const deadline = Date.now() + timeout;
  for (;;) {
    let ok = false;
    try { ok = !!predicate(); } catch (e) { ok = false; }
    if (ok) return true;
    if (Date.now() > deadline) throw new Error('waitFor timeout: ' + label);
    await sleep(step);
  }
}

async function createEnv() {
  const { createServer } = require('./mock_server.js');
  const app = createServer();
  const port = await app.start(0);
  const wx = makeWx(port);
  global.wx = wx;
  return { app, port, wx };
}

function resolveWorkspace() {
  if (process.env.WORKSPACE) return process.env.WORKSPACE;
  const local = path.resolve(__dirname, '..', '..', 'environment', 'workspace');
  if (fs.existsSync(local)) return local;
  return '/workspace';
}

module.exports = {
  deepClone,
  setByPath,
  makeWx,
  resetModules,
  loadPage,
  inputEvent,
  datasetEvent,
  sleep,
  waitFor,
  createEnv,
  resolveWorkspace
};
