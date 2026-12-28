// 第二实现·全局状态：Map + Set 订阅表 + 显式迁移旧缓存
const NEW_KEY = 'campus_market_state_v2';
const OLD_FAV_KEY = 'fav_ids';

const subs = new Set();
let mem = null;

function toIdSet(value) {
  const set = new Set();
  const eat = (s) => String(s).split(',').forEach((p) => { const t = p.trim(); if (t) set.add(t); });
  if (typeof value === 'string') eat(value);
  else if (Array.isArray(value)) {
    value.forEach((item) => {
      if (typeof item === 'string') eat(item);
      else if (item && typeof item === 'object' && item.id != null) eat(item.id);
    });
  } else if (value && typeof value === 'object') {
    Object.keys(value).forEach((k) => { if (value[k]) set.add(k); });
  }
  return set;
}

function boot() {
  if (mem) return mem;
  let favs = null;
  let raw;
  try { raw = wx.getStorageSync(NEW_KEY); } catch (e) { raw = null; }
  if (raw && typeof raw === 'object' && raw.favorites !== undefined && raw.favorites !== null) {
    favs = toIdSet(raw.favorites);
  }
  if (!favs) {
    let old;
    try { old = wx.getStorageSync(OLD_FAV_KEY); } catch (e) { old = null; }
    favs = toIdSet(old);
  }
  mem = { favs, unread: 0 };
  return mem;
}

function write() {
  const m = boot();
  try {
    wx.setStorageSync(NEW_KEY, { v: 2, favorites: Array.from(m.favs), readIds: [] });
  } catch (e) { /* 忽略存储异常 */ }
}

function publish() {
  const m = boot();
  const snap = { favorites: Array.from(m.favs), readIds: [], unread: m.unread };
  subs.forEach((fn) => { try { fn(snap); } catch (e) { /* 忽略订阅者异常 */ } });
}

function badge() {
  const n = boot().unread;
  if (n > 0) {
    if (typeof wx.setTabBarBadge === 'function') wx.setTabBarBadge({ index: 1, text: n > 99 ? '99+' : '' + n });
  } else if (typeof wx.removeTabBarBadge === 'function') {
    wx.removeTabBarBadge({ index: 1 });
  }
}

module.exports = {
  getFavorites: () => Array.from(boot().favs),
  isFavorite: (id) => boot().favs.has(id),
  toggleFavorite(id) {
    const m = boot();
    if (m.favs.has(id)) m.favs.delete(id); else m.favs.add(id);
    write();
    publish();
    return m.favs.has(id);
  },
  getUnread: () => boot().unread,
  setUnread(n) {
    boot().unread = Math.max(0, Math.round(Number(n) || 0));
    badge();
    publish();
  },
  subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    subs.add(fn);
    return () => { subs.delete(fn); };
  },
  refreshUnread() {
    return Promise.resolve()
      .then(() => require('../services/goods.js').fetchMessages())
      .then((res) => {
        const n = res && typeof res.unread === 'number' ? res.unread : 0;
        module.exports.setUnread(n);
        return n;
      });
  }
};
