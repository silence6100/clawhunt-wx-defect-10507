// 全局状态模块：收藏集合、未读计数与页面间同步。
// 约定：状态持久化在 storage 的 campus_market_state_v2 键下，形如 { v: 2, favorites: ['g_001'] }。
const STORAGE_KEY = 'campus_market_state_v2';

let state = null;
const listeners = [];

function load() {
  if (state) return state;
  const raw = wx.getStorageSync(STORAGE_KEY);
  state = raw && typeof raw === 'object' ? raw : { favorites: [] };
  if (!Array.isArray(state.favorites)) state.favorites = [];
  if (typeof state.unread !== 'number') state.unread = 0;
  return state;
}

function persist() {
  wx.setStorageSync(STORAGE_KEY, { v: 2, favorites: state.favorites.slice() });
}

function getFavorites() {
  return load().favorites.slice();
}

function isFavorite(id) {
  return load().favorites.indexOf(id) >= 0;
}

// 切换收藏，返回切换后的状态。
function toggleFavorite(id) {
  const s = load();
  const i = s.favorites.indexOf(id);
  if (i >= 0) s.favorites.splice(i, 1);
  else s.favorites.push(id);
  persist();
  return s.favorites.indexOf(id) >= 0;
}

function getUnread() {
  return load().unread || 0;
}

function setUnread(n) {
  load().unread = Math.max(0, Number(n) || 0);
}

// 订阅状态变化，返回取消订阅函数。
function subscribe(fn) {
  if (typeof fn === 'function') listeners.push(fn);
  return function () {};
}

// 拉取消息接口并刷新未读数，resolve 为最新未读数。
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
