// 发布闲置商品页
const { createGoods } = require('../../services/goods.js');
const { validateForm } = require('../../utils/validators.js');
const { yuanToCents } = require('../../utils/format.js');

const MAX_IMAGES = 9;

// 本次「发布」的待重放请求：同一份表单内容重试时复用同一个 clientRequestId；
// 表单内容变化或提交成功后重新生成，保证既不重复写入、也不吞掉用户真实的新发布。
let pending = null;

function toText(v) {
  return String(v === null || v === undefined ? '' : v).trim();
}

function newRequestId() {
  return 'cr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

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
          if (current.indexOf(p) >= 0) return; // 重复路径忽略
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
    if (this.data.submitting) return; // 防连点：提交中直接忽略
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
    const signature = JSON.stringify(payload);
    if (!pending || pending.signature !== signature) {
      pending = { signature: signature, key: newRequestId() };
    }
    payload.clientRequestId = pending.key;
    this.setData({ submitting: true });
    createGoods(payload)
      .then(() => {
        pending = null;
        this.setData({ submitting: false });
        wx.showToast({ title: '发布成功', icon: 'success' });
        wx.navigateBack();
      })
      .catch((e) => {
        // 保留 pending：同一内容重试复用同一个 clientRequestId，服务端据此去重
        this.setData({ submitting: false });
        wx.showToast({ title: (e && e.message) || '发布失败', icon: 'none' });
      });
  }
});
