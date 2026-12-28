// 兼容旧数据：接口/缓存里字段缺省或类型不规范的记录，统一归一化为页面可直接渲染的结构。
// 规则：title 缺省 → '未命名商品'；description 缺省 → ''；images 非数组 → []；
//       category 缺省 → 'book'；priceCents 为数字字符串时按数字解析，缺失/非法 → 0。
const DEFAULT_TITLE = '未命名商品';
const DEFAULT_CATEGORY = 'book';

function toText(v) {
  return v === null || v === undefined ? '' : String(v);
}

function normalizeTitle(v) {
  const s = toText(v).trim();
  return s || DEFAULT_TITLE;
}

function normalizePriceCents(v) {
  if (v === null || v === undefined || v === '') return 0;
  const n = typeof v === 'string' ? Number(v.trim()) : Number(v);
  if (!isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

function normalizeGoods(raw) {
  const g = raw && typeof raw === 'object' ? raw : {};
  const out = Object.assign({}, g);
  out.id = g.id === null || g.id === undefined ? '' : String(g.id);
  out.title = normalizeTitle(g.title);
  out.description = g.description === null || g.description === undefined ? '' : String(g.description);
  out.category = g.category ? String(g.category) : DEFAULT_CATEGORY;
  out.images = Array.isArray(g.images) ? g.images.slice() : [];
  out.priceCents = normalizePriceCents(g.priceCents);
  return out;
}

module.exports = { normalizeGoods, normalizeTitle, normalizePriceCents, DEFAULT_TITLE, DEFAULT_CATEGORY };
