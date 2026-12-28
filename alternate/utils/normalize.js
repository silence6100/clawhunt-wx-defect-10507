// 第二实现·旧数据归一化：默认值表 + 逐字段兜底
const DEFAULTS = {
  title: '未命名商品',
  description: '',
  category: 'book',
  images: []
};

function pickText(v, fallback) {
  const s = v == null ? '' : String(v).trim();
  return s.length ? s : fallback;
}

function money(v) {
  if (v == null || v === '') return 0;
  const n = Number(typeof v === 'string' ? v.trim() : v);
  if (!isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

function normalizeGoods(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = Object.assign({}, src);
  out.id = src.id == null ? '' : String(src.id);
  out.title = pickText(src.title, DEFAULTS.title);
  out.description = src.description == null ? DEFAULTS.description : String(src.description);
  out.category = src.category ? String(src.category) : DEFAULTS.category;
  out.images = Array.isArray(src.images) ? src.images.concat([]) : [];
  out.priceCents = money(src.priceCents);
  return out;
}

module.exports = { normalizeGoods, DEFAULT_TITLE: DEFAULTS.title, defaultCategory: () => DEFAULTS.category };
