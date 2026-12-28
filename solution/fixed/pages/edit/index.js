// 编辑闲置商品页
const { fetchGoodsDetail, updateGoods } = require('../../services/goods.js');
const { validateForm } = require('../../utils/validators.js');
const { yuanToCents, centsToYuan } = require('../../utils/format.js');
const { normalizeGoods } = require('../../utils/normalize.js');

const MAX_IMAGES = 9;

function toText(v) {
  return String(v === null || v === undefined ? '' : v).trim();
}

Page({
  data: {
    goodsId: '',
    form: {
      title: '',
      description: '',
      priceYuan: '',
      images: [],
      category: 'book'
    },
    loaded: false,
    submitting: false
  },

  onLoad(options) {
    const id = (options && options.id) || '';
    this.setData({ goodsId: id });
    if (!id) return;
    fetchGoodsDetail(id).then((raw) => {
      const g = normalizeGoods(raw);
      // 用路径写法逐字段回填，保留 form 上的其它字段，避免整对象覆盖丢字段
      this.setData({
        loaded: true,
        'form.title': g.title,
        'form.description': g.description,
        'form.priceYuan': centsToYuan(g.priceCents),
        'form.images': g.images.slice(),
        'form.category': g.category
      });
    });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ ['form.' + field]: e.detail.value });
  },

  selectCategory(e) {
    this.setData({ 'form.category': e.currentTarget.dataset.category });
  },

  chooseImages() {
    const current = this.data.form.images.slice();
    if (current.length >= MAX_IMAGES) {
      wx.showToast({ title: '最多上传 ' + MAX_IMAGES + ' 张图片', icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: MAX_IMAGES - current.length,
      mediaType: ['image'],
      success: (res) => {
        const files = (res && res.tempFiles) || [];
        let overflow = current.length + files.length > MAX_IMAGES;
        files.forEach((f) => {
          const p = f && f.tempFilePath;
          if (!p) return;
          if (current.indexOf(p) >= 0) return;
          if (current.length >= MAX_IMAGES) { overflow = true; return; }
          current.push(p);
        });
        this.setData({ 'form.images': current });
        if (overflow) {
          wx.showToast({ title: '最多上传 ' + MAX_IMAGES + ' 张图片，已保留前 ' + MAX_IMAGES + ' 张', icon: 'none' });
        }
      }
    });
  },

  removeImage(e) {
    const index = Number(e.currentTarget.dataset.index);
    const images = this.data.form.images.slice();
    if (index >= 0 && index < images.length) {
      images.splice(index, 1);
      this.setData({ 'form.images': images });
    }
  },

  submit() {
    if (this.data.submitting) return; // 防连点
    const form = this.data.form;
    const err = validateForm(form);
    if (err) {
      wx.showToast({ title: err, icon: 'none' });
      return;
    }
    const payload = {
      title: toText(form.title),
      description: toText(form.description),
      priceCents: yuanToCents(toText(form.priceYuan)),
      images: form.images.slice(),
      category: form.category
    };
    this.setData({ submitting: true });
    updateGoods(this.data.goodsId, payload)
      .then(() => {
        this.setData({ submitting: false });
        wx.showToast({ title: '保存成功', icon: 'success' });
        wx.navigateBack();
      })
      .catch((e) => {
        this.setData({ submitting: false });
        wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' });
      });
  }
});
