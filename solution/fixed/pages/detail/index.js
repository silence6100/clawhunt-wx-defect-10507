// 详情页：加载商品、收藏切换、进入编辑
const { fetchGoodsDetail } = require('../../services/goods.js');
const store = require('../../utils/store.js');
const { centsToYuan } = require('../../utils/format.js');
const { normalizeGoods } = require('../../utils/normalize.js');

Page({
  data: {
    goods: null,
    loading: true,
    error: '',
    favorited: false
  },

  onLoad(options) {
    const id = options && options.id;
    if (!id) {
      this.setData({ loading: false, error: '缺少商品编号' });
      return;
    }
    this.setData({ favorited: store.isFavorite(id) });
    fetchGoodsDetail(id)
      .then((raw) => {
        const g = normalizeGoods(raw);
        this.setData({
          loading: false,
          favorited: store.isFavorite(g.id || id),
          goods: Object.assign({}, g, { priceYuan: centsToYuan(g.priceCents) })
        });
      })
      .catch((e) => {
        this.setData({ loading: false, error: e.message || '加载失败' });
      });
  },

  toggleFavorite() {
    const g = this.data.goods;
    if (!g) return;
    const fav = store.toggleFavorite(g.id);
    this.setData({ favorited: fav });
    wx.showToast({ title: fav ? '已收藏' : '已取消收藏', icon: 'none' });
  },

  goEdit(e) {
    const id = (e && e.currentTarget && e.currentTarget.dataset.id) || (this.data.goods && this.data.goods.id);
    wx.navigateTo({ url: '/pages/edit/index?id=' + id });
  }
});
