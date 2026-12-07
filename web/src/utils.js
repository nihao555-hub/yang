export const cx = (...args) => args.filter(Boolean).join(' ');

export const nf = (n) => {
  const num = Number(n || 0);
  if (num >= 100000000) return `${(num / 100000000).toFixed(1)}亿`;
  if (num >= 10000) return `${(num / 10000).toFixed(1)}w`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return String(num);
};

export function timeAgo(iso) {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  const diff = Math.max(0, Date.now() - t);
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} 天前`;
  return new Date(iso).toLocaleDateString('zh-CN');
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(
    d.getHours()
  ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatClock(iso) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(
    d.getSeconds()
  ).padStart(2, '0')}`;
}

export const SOURCE_LABEL = {
  foryou: '推荐页',
  keyword: '关键词',
  hashtag: '话题标签',
};

export const TYPE_META = {
  watch: { label: '观看', color: 'var(--cyan)' },
  like: { label: '点赞', color: 'var(--pink)' },
  comment: { label: '评论', color: 'var(--purple)' },
  favorite: { label: '收藏', color: 'var(--amber)' },
};

export const STATUS_META = {
  ready: { label: '已登录', tone: 'green' },
  running: { label: '运行中', tone: 'cyan' },
  offline: { label: '未登录', tone: 'muted' },
  error: { label: '异常', tone: 'red' },
};

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg,#fe2c55,#7a1fff)',
  'linear-gradient(135deg,#25f4ee,#0b7ea6)',
  'linear-gradient(135deg,#ffb020,#fe2c55)',
  'linear-gradient(135deg,#9b8cff,#3d2bd9)',
  'linear-gradient(135deg,#33d69f,#0f7a5c)',
  'linear-gradient(135deg,#ff7a9c,#fe2c55)',
];

export function avatarGradient(name = '') {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_GRADIENTS[h % AVATAR_GRADIENTS.length];
}

export function initials(name = '') {
  const clean = name.trim();
  if (!clean) return 'T';
  if (/[\u4e00-\u9fa5]/.test(clean)) return clean.slice(0, 1);
  return clean.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

export const pct = (n) => `${Math.round(Number(n) || 0)}%`;
