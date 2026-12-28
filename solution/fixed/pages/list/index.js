// 列表页：分页加载、下拉刷新、收藏标记与未读提示
const { fetchGoodsList } = require('../../services/goods.js');
const store = require('../../utils/store.js');
const { normalizeGoods } = require('../../utils/normalize.js');

const PAGE_SIZE = 10;

Page({
  data: {
    items: [],
    page: 1,
    total: 0,
    loading: false,
    finished: false,
    favCount: 0,
    unread: 0
  },

  onLoad() {
    this.__unsub = store.subscribe((s) => this.applyState(s));
    this.applyState({ favorites: store.getFavorites(), unread: store.getUnread() });
    this.loadPage(1);
  },

  onShow() {
    this.applyState({ favorites: store.getFavorites(), unread: store.getUnread() });
    Promise.resolve(store.refreshUnread()).catch(() => {});
  },

  onUnload() {
    if (this.__unsub) this.__unsub();
  },

  // 把全局状态（收藏集合、未读数）应用到当前页面的 data 上
  applyState(s) {
    if (!s) return;
    const favs = s.favorites || [];
    const items = this.data.items.map((it) => Object.assign({}, it, { favorited: favs.indexOf(it.id) >= 0 }));
    this.setData({ items, favCount: favs.length, unread: s.unread || 0 });
  },

  onPullDownRefresh() {
    this.loadPage(1).then(() => {
      if (wx.stopPullDownRefresh) wx.stopPullDownRefresh();
    });
  },

  onReachBottom() {
    if (this.data.loading || this.data.finished) return;
    this.loadPage(this.data.page + 1);
  },

  loadPage(page) {
    this.setData({ loading: true });
    return fetchGoodsList(page, PAGE_SIZE)
      .then((res) => {
        const items = (res.items || []).map((raw) => {
          const it = normalizeGoods(raw);
          it.favorited = store.isFavorite(it.id);
          return it;
        });
        const merged = page === 1 ? items : this.data.items.concat(items);
        this.setData({
          items: merged,
          page: page,
          total: res.total || 0,
          finished: merged.length >= (res.total || 0) || items.length < PAGE_SIZE,
          loading: false,
          favCount: store.getFavorites().length
        });
        return res;
      })
      .catch(() => {
        this.setData({ loading: false });
      });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/detail/index?id=' + id });
  },

  goPublish() {
    wx.navigateTo({ url: '/pages/publish/index' });
  }
});
