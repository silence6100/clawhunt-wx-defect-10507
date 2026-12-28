// 发布/编辑表单校验。返回空字符串表示通过，否则返回给用户看的提示文案。
// 规则（与 instruction.md 一致）：
//   标题：去首尾空白后 1–40 字
//   描述：去首尾空白后不超过 500 字（可为空）
//   价格：最多两位小数的正数，范围 0.01–99999.99 元
const { yuanToCents } = require('./format.js');

const TITLE_MAX = 40;
const DESCRIPTION_MAX = 500;
const PRICE_MAX_CENTS = 9999999;
const PRICE_RE = /^\d+(\.\d{1,2})?$/;

function toText(v) {
  return String(v === null || v === undefined ? '' : v).trim();
}

function validateTitle(title) {
  const t = toText(title);
  if (!t) return '请填写商品标题';
  if (t.length > TITLE_MAX) return '商品标题不能超过 ' + TITLE_MAX + ' 个字';
  return '';
}

function validateDescription(description) {
  const d = toText(description);
  if (d.length > DESCRIPTION_MAX) return '商品描述不能超过 ' + DESCRIPTION_MAX + ' 个字';
  return '';
}

function validatePrice(priceYuan) {
  const s = toText(priceYuan);
  if (!s) return '请填写价格';
  if (!PRICE_RE.test(s)) return '价格格式不正确，最多保留两位小数';
  const cents = yuanToCents(s);
  if (!Number.isInteger(cents) || cents < 1) return '价格必须大于 0';
  if (cents > PRICE_MAX_CENTS) return '价格不能超过 99999.99 元';
  return '';
}

function validateForm(form) {
  const f = form || {};
  return (
    validateTitle(f.title) ||
    validateDescription(f.description) ||
    validatePrice(f.priceYuan) ||
    ''
  );
}

module.exports = { validateTitle, validateDescription, validatePrice, validateForm };
