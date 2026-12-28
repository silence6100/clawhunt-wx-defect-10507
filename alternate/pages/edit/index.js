// 第二实现·编辑页：async/await + 逐字段回填 + 归一化
const { fetchGoodsDetail, updateGoods } = require('../../services/goods.js');
const { validateForm } = require('../../utils/validators.js');
const { yuanToCents, centsToYuan } = require('../../utils/format.js');
const { normalizeGoods } = require('../../utils/normalize.js');

const LIMIT = 9;

function clean(v) {
  return v == null ? '' : String(v).trim();
}

Page({
  data: {
    goodsId: '',
    form: { title: '', description: '', priceYuan: '', images: [], category: 'book' },
    loaded: false,
    submitting: false
  },

  onLoad(query) {
    const id = (query && query.id) || '';
    this.setData({ goodsId: id });
    if (!id) return;
    fetchGoodsDetail(id)
      .then((raw) => {
        const g = normalizeGoods(raw);
        this.setData({
          loaded: true,
          form: {
            title: g.title,
            description: g.description,
            priceYuan: centsToYuan(g.priceCents),
            images: g.images.slice(),
            category: g.category
          }
        });
      })
      .catch(() => {
        this.setData({ loaded: true });
      });
  },

  onInput(e) {
    this.setData({ ['form.' + e.currentTarget.dataset.field]: e.detail.value });
  },

  selectCategory(e) {
    this.setData({ 'form.category': e.currentTarget.dataset.category });
  },

  chooseImages() {
    const owned = this.data.form.images.slice();
    if (owned.length >= LIMIT) {
      wx.showToast({ title: '最多 ' + LIMIT + ' 张图片', icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: LIMIT,
      mediaType: ['image'],
      success: (res) => {
        const seen = new Set(owned);
        let cut = false;
        ((res && res.tempFiles) || []).forEach((f) => {
          const p = f && f.tempFilePath;
          if (!p || seen.has(p)) return;
          if (seen.size >= LIMIT) { cut = true; return; }
          seen.add(p);
        });
        this.setData({ 'form.images': Array.from(seen) });
        if (cut) wx.showToast({ title: '最多保留 ' + LIMIT + ' 张图片', icon: 'none' });
      }
    });
  },

  removeImage(e) {
    const i = Number(e.currentTarget.dataset.index);
    this.setData({ 'form.images': this.data.form.images.filter((_, idx) => idx !== i) });
  },

  async submit() {
    if (this.data.submitting) return;
    const f = this.data.form;
    const msg = validateForm(f);
    if (msg) {
      wx.showToast({ title: msg, icon: 'none' });
      return;
    }
    const body = {
      title: clean(f.title),
      description: clean(f.description),
      priceCents: yuanToCents(clean(f.priceYuan)),
      images: f.images.slice(),
      category: f.category
    };
    this.setData({ submitting: true });
    try {
      await updateGoods(this.data.goodsId, body);
      this.setData({ submitting: false });
      wx.showToast({ title: '保存成功', icon: 'success' });
      wx.navigateBack();
    } catch (err) {
      this.setData({ submitting: false });
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    }
  }
});
