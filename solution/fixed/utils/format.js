// 金额换算：后端统一以「分」为整数存储，页面以「元」展示与输入。
function centsToYuan(cents) {
  const n = Number(cents);
  if (!isFinite(n)) return '0.00';
  return (n / 100).toFixed(2);
}

// 把用户输入的「元」转成「分」：按字符串拆分整数与小数部分，避免浮点误差。
// 非法输入（负数、非数字、超过两位小数）返回 NaN，由校验层拦截。
function yuanToCents(input) {
  const s = String(input === null || input === undefined ? '' : input).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  const parts = s.split('.');
  const intPart = parseInt(parts[0], 10);
  const decPart = parseInt(((parts[1] || '') + '00').slice(0, 2), 10);
  if (!isFinite(intPart) || !isFinite(decPart)) return NaN;
  return intPart * 100 + decPart;
}

module.exports = { centsToYuan, yuanToCents };
