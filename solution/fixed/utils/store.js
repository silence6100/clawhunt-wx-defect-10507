// 全局状态模块：收藏集合、未读计数与页面间同步。
// 约定：状态持久化在 storage 的 campus_market_state_v2 键下，形如 { v: 2, favorites: ['g_001'] }；
//       旧版本把收藏写在 fav_ids 键下（逗号分隔字符串 / 数组 / {id:true} 映射），读取时需兼容。
const STORAGE_KEY = 'campus_market_state_v2';
const LEGACY_FAV_KEY = 'fav_ids';
const BADGE_INDEX = 1; // tabBar 第 2 项是「消息」

let state = null;
const listeners = [];

function safeGet(key) {
  try {
    return wx.getStorageSync(key);
  } catch (e) {
    return undefined;
  }
}

// 把各种历史写法归一化为去重后的 id 字符串数组：
//   'g_001,g_002' / ['g_001'] / [{ id: 'g_001' }] / { g_001: true }
function normalizeIds(raw) {
  const out = [];
  const add = function (v) {
    if (typeof v !== 'string') return;
    v.split(',').forEach(function (part) {
      const s = part.trim();
      if (s && out.indexOf(s) < 0) out.push(s);
    });
  };
  if (Array.isArray(raw)) {
    raw.forEach(function (it) {
      if (typeof it === 'string') add(it);
      else if (it && typeof it === 'object' && it.id !== undefined && it.id !== null) add(String(it.id));
    });
  } else if (typeof raw === 'string') {
    add(raw);
  } else if (raw && typeof raw === 'object') {
    Object.keys(raw).forEach(function (k) {
      if (raw[k]) add(k);
    });
  }
  return out;
}

function load() {
  if (state) return state;
  const raw = safeGet(STORAGE_KEY);
  let favorites = [];
  let readIds = [];
  let hasNew = false;
  if (raw && typeof raw === 'object') {
    if (raw.favorites !== undefined && raw.favorites !== null) {
      favorites = normalizeIds(raw.favorites);
      hasNew = true;
    }
    if (raw.readIds !== undefined && raw.readIds !== null) readIds = normalizeIds(raw.readIds);
  }
  if (!hasNew) favorites = normalizeIds(safeGet(LEGACY_FAV_KEY));
  state = { favorites: favorites, readIds: readIds, unread: 0 };
  return state;
}

function persist() {
  const s = load();
  try {
    wx.setStorageSync(STORAGE_KEY, { v: 2, favorites: s.favorites.slice(), readIds: s.readIds.slice() });
  } catch (e) {
    // 存储失败不影响内存状态
  }
}

function snapshot() {
  const s = load();
  return { favorites: s.favorites.slice(), readIds: s.readIds.slice(), unread: s.unread };
}

function emit() {
  const snap = snapshot();
  listeners.slice().forEach(function (fn) {
    try {
      fn(snap);
    } catch (e) {
      // 单个订阅者异常不影响其它页面
    }
  });
}

// 未读数变化时同步 tabBar 徽标：>0 显示数字，0 移除徽标
function applyBadge() {
  const n = load().unread;
  try {
    if (n > 0) {
      if (typeof wx.setTabBarBadge === 'function') {
        wx.setTabBarBadge({ index: BADGE_INDEX, text: n > 99 ? '99+' : String(n) });
      }
    } else if (typeof wx.removeTabBarBadge === 'function') {
      wx.removeTabBarBadge({ index: BADGE_INDEX });
    }
  } catch (e) {
    // 非 tabBar 环境忽略
  }
}

function getFavorites() {
  return load().favorites.slice();
}

function isFavorite(id) {
  return load().favorites.indexOf(id) >= 0;
}

// 切换收藏：持久化 + 通知所有已订阅页面
function toggleFavorite(id) {
  const s = load();
  const i = s.favorites.indexOf(id);
  if (i >= 0) s.favorites.splice(i, 1);
  else s.favorites.push(id);
  persist();
  emit();
  return s.favorites.indexOf(id) >= 0;
}

function getUnread() {
  return load().unread;
}

// 更新未读数：同步徽标 + 通知所有已订阅页面
function setUnread(n) {
  const s = load();
  s.unread = Math.max(0, Math.round(Number(n) || 0));
  applyBadge();
  emit();
}

// 订阅状态变化，返回取消订阅函数
function subscribe(fn) {
  if (typeof fn !== 'function') return function () {};
  listeners.push(fn);
  return function () {
    const i = listeners.indexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
}

// 拉取消息接口并刷新未读数，resolve 为最新未读数
function refreshUnread() {
  return Promise.resolve()
    .then(function () {
      return require('../services/goods.js').fetchMessages();
    })
    .then(function (res) {
      const n = res && typeof res.unread === 'number' ? res.unread : 0;
      setUnread(n);
      return n;
    });
}

module.exports = {
  getFavorites,
  isFavorite,
  toggleFavorite,
  getUnread,
  setUnread,
  subscribe,
  refreshUnread
};
