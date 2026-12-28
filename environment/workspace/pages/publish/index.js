// 发布闲置商品页
const { createGoods } = require('../../services/goods.js');
const { validateForm } = require('../../utils/validators.js');
const { yuanToCents } = require('../../utils/format.js');

Page({
  data: {
    form: {
      title: '',
      description: '',
      priceYuan: '',
      images: [],
      category: 'book'
    },
    submitting: false
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ ['form.' + field]: e.detail.value });
  },

  selectCategory(e) {
    this.setData({ 'form.category': e.currentTarget.dataset.category });
  },

  chooseImages() {
    wx.chooseMedia({
      count: 9,
      mediaType: ['image'],
      success: (res) => {
        const files = (res && res.tempFiles) || [];
        const paths = files.map((f) => f.tempFilePath);
        const images = this.data.form.images.concat(paths);
        this.setData({ 'form.images': images });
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
    const form = this.data.form;
    const err = validateForm(form);
    if (err) {
      wx.showToast({ title: err, icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    const payload = {
      title: form.title,
      description: form.description,
      priceCents: yuanToCents(form.priceYuan),
      images: form.images,
      category: form.category
    };
    createGoods(payload)
      .then(() => {
        this.setData({ submitting: false });
        wx.showToast({ title: '发布成功', icon: 'success' });
        wx.navigateBack();
      })
      .catch((e) => {
        wx.showToast({ title: (e && e.message) || '发布失败', icon: 'none' });
      });
  }
});
