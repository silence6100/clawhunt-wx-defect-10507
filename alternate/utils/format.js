// 第二实现·金额换算：字符串对齐法（不依赖浮点乘法）
function centsToYuan(cents) {
  const num = Number(cents);
  if (!isFinite(num) || num < 0) return '0.00';
  const whole = Math.floor(num / 100);
  const frac = Math.round(num - whole * 100);
  return whole + '.' + String(frac).padStart(2, '0');
}

function yuanToCents(input) {
  if (input === null || input === undefined) return NaN;
  const raw = String(input).trim();
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw);
  if (!m) return NaN;
  const frac = (m[2] || '').padEnd(2, '0');
  return Number(m[1]) * 100 + Number(frac);
}

module.exports = { centsToYuan, yuanToCents };
