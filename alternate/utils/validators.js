// 第二实现·表单校验：规则表驱动
const { yuanToCents } = require('./format.js');

function text(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

const RULES = {
  title(v) {
    const t = text(v);
    if (t.length === 0) return '商品标题不能为空';
    return t.length <= 40 ? '' : '商品标题最多 40 字';
  },
  description(v) {
    return text(v).length <= 500 ? '' : '商品描述最多 500 字';
  },
  priceYuan(v) {
    const s = text(v);
    if (s === '') return '商品价格不能为空';
    const cents = yuanToCents(s);
    if (!Number.isInteger(cents)) return '价格需为数字，最多两位小数';
    if (cents < 1) return '价格必须大于 0 元';
    if (cents > 9999999) return '价格不能超过 99999.99 元';
    return '';
  }
};

function check(name, value) {
  return RULES[name](value);
}

function validateForm(form) {
  const f = form || {};
  for (const name of ['title', 'description', 'priceYuan']) {
    const msg = check(name, f[name]);
    if (msg) return msg;
  }
  return '';
}

module.exports = {
  validateTitle: (v) => check('title', v),
  validateDescription: (v) => check('description', v),
  validatePrice: (v) => check('priceYuan', v),
  validateForm
};
