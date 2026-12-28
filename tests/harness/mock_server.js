// mock 后端（评测副本）：与 workspace/mocks/server.js 行为一致，独立保存以防被提交代码改动。
// 接口：
//   GET  /api/goods?page=&pageSize=      -> { code:0, data:{ items,total,page,pageSize } }
//   GET  /api/goods/:id                  -> { code:0, data:goods }
//   POST /api/goods                      -> { code:0, data:{ id } }   （支持 clientRequestId 幂等）
//   PUT  /api/goods/:id                  -> { code:0, data:{ id } }
//   GET  /api/messages                   -> { code:0, data:{ items, unread } }
//   POST /api/messages/read-all          -> { code:0, data:{ unread } }
//   POST /api/messages/:id/read          -> { code:0, data:{ unread } }
// 说明：
//   1) 后端不替客户端做表单校验（真实业务里校验在客户端完成，后端只落库），便于观察客户端是否拦截了非法输入。
//   2) 幂等：POST /api/goods 若带非空字符串 clientRequestId，同一 clientRequestId 只创建一件商品，
//      重复请求返回同一个 id 且不新增记录（模拟服务端去重）。
//   3) 评测控制项（state 上直接改）：created/updated 记录原始请求体；failNextCreate/failNextUpdate 使下一次写请求直接 500；
//      createThenFail 使商品已落库但本次响应返回 500（模拟"服务端已成功、客户端超时/失败"）。
'use strict';
const http = require('http');

function seedGoods() {
  const cats = ['book', 'digital', 'sport', 'life'];
  const items = [];
  for (let i = 1; i <= 12; i++) {
    items.push({
      id: 'g_' + String(i).padStart(3, '0'),
      title: '示例商品 ' + i,
      description: '九成新，功能正常，凭学生证可当面交易。编号 ' + i,
      priceCents: 1000 + i * 537,
      images: ['https://cdn.local/goods/' + i + '-1.jpg'],
      category: cats[i % cats.length],
      createdAt: 1766900000000 + i * 1000
    });
  }
  return items;
}

function seedMessages() {
  const rows = [
    ['m_001', 'chat', '买家提问：键盘还在吗？', '同学你好，这个键盘还在吗？明天下午方便在图书馆门口交易吗？', true, 'g_003'],
    ['m_002', 'order', '订单已完成', '你卖出的「示例商品 5」已确认收货，货款已结算。', true, 'g_005'],
    ['m_003', 'chat', '买家提问：可以小刀吗？', '这个价格能再便宜一点吗？如果可以我马上拍。', false, 'g_008'],
    ['m_004', 'system', '你的商品被收藏了 3 次', '「示例商品 2」最近一周被 3 位同学收藏，建议补充实拍图。', false, 'g_002'],
    ['m_005', 'order', '新订单待发货', '买家已付款，请在 24 小时内完成线下交付并确认。', false, 'g_007'],
    ['m_006', 'price', '价格提醒：同类商品降价', '你收藏的「示例商品 11」降价 12%，当前 ¥68.90。', false, 'g_011'],
    ['m_007', 'chat', '买家提问：有发票吗？', '请问这个还有购买凭证或者发票吗？', false, 'g_010'],
    ['m_008', 'system', '资料审核通过', '你新增的实名信息已审核通过，商品将获得更多曝光。', false, '']
  ];
  return rows.map(function (r, i) {
    return { id: r[0], type: r[1], title: r[2], body: r[3], read: r[4], goodsId: r[5], createdAt: 1766901000000 + i * 60000 };
  });
}

function createServer() {
  const state = {
    goods: seedGoods(),
    nextId: 100,
    created: [],           // 收到的所有 POST /api/goods 请求体（含非法/重复）
    updated: [],           // 收到的所有 PUT 请求体
    failNextCreate: 0,     // 接下来 N 次 POST /api/goods 直接返回 500（不落库）
    failNextUpdate: 0,     // 接下来 N 次 PUT 返回 500（不落库）
    createThenFail: 0,     // 接下来 N 次 POST 落库后仍返回 500（模拟响应丢失）
    idem: {},              // clientRequestId -> goodsId
    messages: seedMessages(),
    nextMsgId: 100
  };

  function send(res, status, body) {
    const text = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text) });
    res.end(text);
  }

  function readBody(req) {
    return new Promise((resolve) => {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { resolve({ __invalid: true, raw }); }
      });
    });
  }

  function unreadCount() {
    return state.messages.filter((m) => !m.read).length;
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = url.pathname;
    const method = req.method.toUpperCase();

    if (method === 'GET' && path === '/api/health') return send(res, 200, { code: 0, data: { ok: true } });

    if (method === 'GET' && path === '/api/goods') {
      const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
      const pageSize = Math.max(1, Math.min(50, parseInt(url.searchParams.get('pageSize') || '10', 10) || 10));
      const all = state.goods.slice().reverse();
      const start = (page - 1) * pageSize;
      return send(res, 200, { code: 0, data: { items: all.slice(start, start + pageSize), total: all.length, page, pageSize } });
    }

    if (method === 'GET' && path === '/api/messages') {
      return send(res, 200, { code: 0, data: { items: state.messages.slice(), unread: unreadCount() } });
    }

    if (method === 'POST' && path === '/api/messages/read-all') {
      state.messages.forEach((m) => { m.read = true; });
      return send(res, 200, { code: 0, data: { unread: unreadCount() } });
    }

    let mm = path.match(/^\/api\/messages\/([^/]+)\/read$/);
    if (mm && method === 'POST') {
      const msg = state.messages.find((x) => x.id === decodeURIComponent(mm[1]));
      if (!msg) return send(res, 404, { code: 404, message: '消息不存在' });
      msg.read = true;
      return send(res, 200, { code: 0, data: { unread: unreadCount() } });
    }

    let m = path.match(/^\/api\/goods\/([^/]+)$/);
    if (m && method === 'GET') {
      const g = state.goods.find((x) => x.id === decodeURIComponent(m[1]));
      if (!g) return send(res, 404, { code: 404, message: '商品不存在' });
      return send(res, 200, { code: 0, data: g });
    }

    if (method === 'POST' && path === '/api/goods') {
      const body = await readBody(req);
      state.created.push(body);
      const key = body && typeof body.clientRequestId === 'string' && body.clientRequestId.trim() ? body.clientRequestId.trim() : '';
      if (key && state.idem[key]) {
        return send(res, 200, { code: 0, data: { id: state.idem[key], replayed: true } });
      }
      if (state.failNextCreate > 0) {
        state.failNextCreate -= 1;
        return send(res, 500, { code: 500, message: '服务繁忙，请稍后再试' });
      }
      const stored = Object.assign({}, body);
      delete stored.clientRequestId;
      const g = Object.assign(stored, { id: 'g_' + (state.nextId++), createdAt: Date.now() });
      state.goods.push(g);
      if (key) state.idem[key] = g.id;
      if (state.createThenFail > 0) {
        state.createThenFail -= 1;
        return send(res, 500, { code: 500, message: '服务繁忙，请稍后再试' });
      }
      return send(res, 200, { code: 0, data: { id: g.id } });
    }

    if (m && method === 'PUT') {
      const body = await readBody(req);
      const id = decodeURIComponent(m[1]);
      state.updated.push({ id, body });
      if (state.failNextUpdate > 0) {
        state.failNextUpdate -= 1;
        return send(res, 500, { code: 500, message: '服务繁忙，请稍后再试' });
      }
      const idx = state.goods.findIndex((x) => x.id === id);
      if (idx < 0) return send(res, 404, { code: 404, message: '商品不存在' });
      state.goods[idx] = Object.assign({}, state.goods[idx], body);
      return send(res, 200, { code: 0, data: { id } });
    }

    return send(res, 404, { code: 404, message: 'not found' });
  });

  return {
    server,
    state,
    start(port) {
      return new Promise((resolve) => {
        server.listen(port || 0, '127.0.0.1', () => resolve(server.address().port));
      });
    },
    close() {
      return new Promise((resolve) => server.close(() => resolve()));
    },
    reset() {
      state.goods = seedGoods();
      state.nextId = 100;
      state.created = [];
      state.updated = [];
      state.failNextCreate = 0;
      state.failNextUpdate = 0;
      state.createThenFail = 0;
      state.idem = {};
      state.messages = seedMessages();
      state.nextMsgId = 100;
    }
  };
}

module.exports = { createServer, seedGoods, seedMessages };

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const app = createServer();
  app.start(port).then((p) => {
    console.log('mock server listening on http://127.0.0.1:' + p);
  });
}
