// 消息中心：未读列表、全部已读、单条已读
const { fetchMessages, readAllMessages, readMessage } = require('../../services/goods.js');
const store = require('../../utils/store.js');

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
        const unread = res && typeof res.unread === 'number'
          ? res.unread
          : items.filter((it) => !it.read).length;
        this.setData({ loading: false, items, unread });
        store.setUnread(unread);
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
        store.setUnread(0);
      })
      .catch((e) => {
        wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' });
      });
  },

  readOne(e) {
    const id = e.currentTarget.dataset.id;
    return readMessage(id)
      .then((res) => {
        const unread = res && typeof res.unread === 'number'
          ? res.unread
          : Math.max(0, this.data.unread - 1);
        this.setData({
          unread,
          items: this.data.items.map((it) => (it.id === id ? Object.assign({}, it, { read: true }) : it))
        });
        store.setUnread(unread);
      })
      .catch((e) => {
        wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' });
      });
  }
});
