// 消息中心：未读列表、全部已读、单条已读
const { fetchMessages, readAllMessages, readMessage } = require('../../services/goods.js');

Page({
  data: {
    items: [],
    unread: 0,
    loading: true
  },

  onLoad() {
    this.loadMessages();
  },

  loadMessages() {
    this.setData({ loading: true });
    return fetchMessages()
      .then((res) => {
        const items = (res && res.items) || [];
        this.setData({ loading: false, items, unread: (res && res.unread) || 0 });
      })
      .catch(() => {
        this.setData({ loading: false });
      });
  },

  markAllRead() {
    return readAllMessages()
      .then(() => {
        this.setData({
          unread: 0,
          items: this.data.items.map((it) => Object.assign({}, it, { read: true }))
        });
      })
      .catch((e) => {
        wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' });
      });
  },

  readOne(e) {
    const id = e.currentTarget.dataset.id;
    return readMessage(id)
      .then((res) => {
        this.setData({
          unread: (res && res.unread) || 0,
          items: this.data.items.map((it) => (it.id === id ? Object.assign({}, it, { read: true }) : it))
        });
      })
      .catch((e) => {
        wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' });
      });
  }
});
