// 第二实现·发布页：async/await + 页面实例内的待重放请求 + Set 去重
const { createGoods } = require('../../services/goods.js');
const { validateForm } = require('../../utils/validators.js');
const { yuanToCents } = require('../../utils/format.js');

const LIMIT = 9;
let seq = 0;

function nextKey() {
  seq += 1;
  return 'req-' + Date.now().toString(36) + '-' + seq + '-' + Math.random().toString(36).slice(2, 7);
}

function clean(v) {
  return v == null ? '' : String(v).trim();
}

Page({
  data: {
    form: { title: '', description: '', priceYuan: '', images: [], category: 'book' },
    submitting: false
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
    const arr = this.data.form.images.filter((_, idx) => idx !== i);
    this.setData({ 'form.images': arr });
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
    const fingerprint = JSON.stringify(body);
    const pending = this.__pending;
    if (!pending || pending.fingerprint !== fingerprint) {
      this.__pending = { fingerprint, key: nextKey() };
    }
    body.clientRequestId = this.__pending.key;
    this.setData({ submitting: true });
    try {
      await createGoods(body);
      this.__pending = null;
      this.setData({ submitting: false });
      wx.showToast({ title: '发布成功', icon: 'success' });
      wx.navigateBack();
    } catch (err) {
      this.setData({ submitting: false });
      wx.showToast({ title: (err && err.message) || '发布失败', icon: 'none' });
    }
  }
});
