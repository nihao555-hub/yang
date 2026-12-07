import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
export const PROFILE_DIR = path.join(DATA_DIR, 'profiles');

fs.mkdirSync(PROFILE_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'tokmatrix.db'));
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  handle TEXT DEFAULT '',
  group_name TEXT DEFAULT '未分组',
  persona TEXT DEFAULT '',
  proxy TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  logged_in INTEGER DEFAULT 0,
  status TEXT DEFAULT 'offline',
  last_login_at TEXT,
  last_check_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  account_id TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'foryou',
  source_value TEXT DEFAULT '',
  watch_min INTEGER DEFAULT 8,
  watch_max INTEGER DEFAULT 20,
  like_rate INTEGER DEFAULT 60,
  comment_rate INTEGER DEFAULT 20,
  favorite_rate INTEGER DEFAULT 0,
  auto_comment INTEGER DEFAULT 1,
  comment_pool TEXT DEFAULT '[]',
  daily_watch_limit INTEGER DEFAULT 200,
  daily_like_limit INTEGER DEFAULT 100,
  daily_comment_limit INTEGER DEFAULT 20,
  max_minutes INTEGER DEFAULT 60,
  headless INTEGER DEFAULT 0,
  status TEXT DEFAULT 'idle',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS actions (
  id TEXT PRIMARY KEY,
  account_id TEXT,
  task_id TEXT,
  type TEXT NOT NULL,
  video_url TEXT DEFAULT '',
  video_title TEXT DEFAULT '',
  comment_text TEXT DEFAULT '',
  status TEXT DEFAULT 'success',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  category TEXT DEFAULT '通用',
  used_count INTEGER DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  adb_serial TEXT DEFAULT '',
  appium_url TEXT DEFAULT 'http://127.0.0.1:4723',
  tiktok_package TEXT DEFAULT 'com.zhiliaoapp.musically',
  account_id TEXT DEFAULT '',
  status TEXT DEFAULT 'offline',
  model TEXT DEFAULT '',
  android_version TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  last_seen TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_actions_time ON actions(created_at);
CREATE INDEX IF NOT EXISTS idx_actions_account ON actions(account_id);
CREATE INDEX IF NOT EXISTS idx_tasks_account ON tasks(account_id);
CREATE INDEX IF NOT EXISTS idx_devices_account ON devices(account_id);
`);

/* 旧库迁移：为已存在的 tasks 表补充安卓真机相关字段 */
function ensureColumn(table, column, ddl) {
  const info = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!info.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}
ensureColumn('tasks', 'platform', "platform TEXT DEFAULT 'web'");
ensureColumn('tasks', 'device_id', "device_id TEXT DEFAULT ''");

const nowISO = () => new Date().toISOString();
const uid = () => randomUUID();

const row = (r) => (r ? { ...r } : null);
const rows = (rs) => rs.map((r) => ({ ...r }));

/* ------------------------------- accounts ------------------------------- */
export function listAccounts() {
  return rows(db.prepare('SELECT * FROM accounts ORDER BY created_at ASC').all()).map((a) => ({
    ...a,
    logged_in: !!a.logged_in,
  }));
}

export function getAccount(id) {
  const a = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  return a ? { ...a, logged_in: !!a.logged_in } : null;
}

export function createAccount(data) {
  const acc = {
    id: uid(),
    name: String(data.name || '未命名账号').trim(),
    handle: String(data.handle || '').trim(),
    group_name: String(data.group_name || '未分组').trim() || '未分组',
    persona: String(data.persona || '').trim(),
    proxy: String(data.proxy || '').trim(),
    notes: String(data.notes || '').trim(),
    logged_in: 0,
    status: 'offline',
    last_login_at: null,
    last_check_at: null,
    created_at: nowISO(),
  };
  db.prepare(
    `INSERT INTO accounts (id,name,handle,group_name,persona,proxy,notes,logged_in,status,last_login_at,last_check_at,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    acc.id, acc.name, acc.handle, acc.group_name, acc.persona, acc.proxy, acc.notes,
    0, 'offline', null, null, acc.created_at
  );
  return getAccount(acc.id);
}

const ACCOUNT_FIELDS = ['name', 'handle', 'group_name', 'persona', 'proxy', 'notes', 'logged_in', 'status', 'last_login_at', 'last_check_at'];

export function updateAccount(id, patch) {
  const fields = Object.keys(patch).filter((k) => ACCOUNT_FIELDS.includes(k));
  if (!fields.length) return getAccount(id);
  const sets = fields.map((f) => `${f} = ?`).join(', ');
  const values = fields.map((f) => (f === 'logged_in' ? (patch[f] ? 1 : 0) : patch[f]));
  db.prepare(`UPDATE accounts SET ${sets} WHERE id = ?`).run(...values, id);
  return getAccount(id);
}

export function deleteAccount(id) {
  db.prepare('DELETE FROM tasks WHERE account_id = ?').run(id);
  db.prepare('DELETE FROM actions WHERE account_id = ?').run(id);
  db.prepare("UPDATE devices SET account_id = '' WHERE account_id = ?").run(id);
  db.prepare('DELETE FROM accounts WHERE id = ?').run(id);
}

/* -------------------------------- tasks --------------------------------- */
function parseTask(t) {
  if (!t) return null;
  return {
    ...t,
    auto_comment: !!t.auto_comment,
    headless: !!t.headless,
    comment_pool: JSON.parse(t.comment_pool || '[]'),
  };
}

export function listTasks() {
  return rows(db.prepare('SELECT * FROM tasks ORDER BY created_at DESC').all()).map(parseTask);
}

export function getTask(id) {
  return parseTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id));
}

export function createTask(data) {
  const t = {
    id: uid(),
    name: String(data.name || '未命名任务').trim(),
    account_id: data.account_id,
    source_type: data.source_type || 'foryou',
    source_value: String(data.source_value || '').trim(),
    watch_min: Number(data.watch_min ?? 8),
    watch_max: Number(data.watch_max ?? 20),
    like_rate: Number(data.like_rate ?? 60),
    comment_rate: Number(data.comment_rate ?? 20),
    favorite_rate: Number(data.favorite_rate ?? 0),
    auto_comment: data.auto_comment ? 1 : 0,
    comment_pool: JSON.stringify(Array.isArray(data.comment_pool) ? data.comment_pool : []),
    daily_watch_limit: Number(data.daily_watch_limit ?? 200),
    daily_like_limit: Number(data.daily_like_limit ?? 100),
    daily_comment_limit: Number(data.daily_comment_limit ?? 20),
    max_minutes: Number(data.max_minutes ?? 60),
    headless: data.headless ? 1 : 0,
    platform: data.platform === 'android' ? 'android' : 'web',
    device_id: String(data.device_id || ''),
    status: 'idle',
    created_at: nowISO(),
  };
  db.prepare(
    `INSERT INTO tasks (id,name,account_id,source_type,source_value,watch_min,watch_max,like_rate,comment_rate,favorite_rate,auto_comment,comment_pool,daily_watch_limit,daily_like_limit,daily_comment_limit,max_minutes,headless,platform,device_id,status,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    t.id, t.name, t.account_id, t.source_type, t.source_value, t.watch_min, t.watch_max,
    t.like_rate, t.comment_rate, t.favorite_rate, t.auto_comment, t.comment_pool,
    t.daily_watch_limit, t.daily_like_limit, t.daily_comment_limit, t.max_minutes,
    t.headless, t.platform, t.device_id, t.status, t.created_at
  );
  return getTask(t.id);
}

const TASK_FIELDS = [
  'name', 'account_id', 'source_type', 'source_value', 'watch_min', 'watch_max',
  'like_rate', 'comment_rate', 'favorite_rate', 'auto_comment', 'daily_watch_limit',
  'daily_like_limit', 'daily_comment_limit', 'max_minutes', 'headless', 'status',
  'platform', 'device_id',
];

export function updateTask(id, patch) {
  const fields = Object.keys(patch).filter((k) => TASK_FIELDS.includes(k));
  if (!fields.length) return getTask(id);
  const sets = fields.map((f) => `${f} = ?`).join(', ');
  const values = fields.map((f) => {
    if (f === 'auto_comment' || f === 'headless') return patch[f] ? 1 : 0;
    return patch[f];
  });
  db.prepare(`UPDATE tasks SET ${sets} WHERE id = ?`).run(...values, id);
  return getTask(id);
}

export function deleteTask(id) {
  db.prepare('DELETE FROM actions WHERE task_id = ?').run(id);
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
}

export function setTaskStatus(id, status) {
  db.prepare('UPDATE tasks SET status = ? WHERE id = ?').run(status, id);
}

/* ------------------------------- actions -------------------------------- */
export function addAction(data) {
  const a = {
    id: uid(),
    account_id: data.account_id || null,
    task_id: data.task_id || null,
    type: data.type,
    video_url: data.video_url || '',
    video_title: data.video_title || '',
    comment_text: data.comment_text || '',
    status: data.status || 'success',
    created_at: data.created_at || nowISO(),
  };
  db.prepare(
    `INSERT INTO actions (id,account_id,task_id,type,video_url,video_title,comment_text,status,created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`
  ).run(a.id, a.account_id, a.task_id, a.type, a.video_url, a.video_title, a.comment_text, a.status, a.created_at);
  return a;
}

export function listActions({ account_id, type, limit = 100, since } = {}) {
  let sql = 'SELECT * FROM actions WHERE 1=1';
  const params = [];
  if (account_id) { sql += ' AND account_id = ?'; params.push(account_id); }
  if (type) { sql += ' AND type = ?'; params.push(type); }
  if (since) { sql += ' AND created_at >= ?'; params.push(since); }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(Number(limit) || 100);
  return rows(db.prepare(sql).all(...params));
}

export function countActionsSince(accountId, type, since) {
  const r = db
    .prepare('SELECT COUNT(*) AS n FROM actions WHERE account_id = ? AND type = ? AND created_at >= ?')
    .get(accountId, type, since);
  return Number(r?.n || 0);
}

export function hasAction(accountId, type, videoUrl) {
  if (!videoUrl) return false;
  const r = db
    .prepare('SELECT 1 FROM actions WHERE account_id = ? AND type = ? AND video_url = ? LIMIT 1')
    .get(accountId, type, videoUrl);
  return !!r;
}

/* -------------------------------- devices -------------------------------- */
export function listDevices() {
  return rows(db.prepare('SELECT * FROM devices ORDER BY created_at ASC').all());
}

export function getDevice(id) {
  return row(db.prepare('SELECT * FROM devices WHERE id = ?').get(id));
}

export function getDeviceByAccount(accountId) {
  if (!accountId) return null;
  return row(db.prepare('SELECT * FROM devices WHERE account_id = ? ORDER BY created_at ASC LIMIT 1').get(accountId));
}

export function createDevice(data) {
  const d = {
    id: uid(),
    name: String(data.name || '未命名设备').trim() || '未命名设备',
    adb_serial: String(data.adb_serial || '').trim(),
    appium_url: String(data.appium_url || 'http://127.0.0.1:4723').trim() || 'http://127.0.0.1:4723',
    tiktok_package: String(data.tiktok_package || 'com.zhiliaoapp.musically').trim() || 'com.zhiliaoapp.musically',
    account_id: String(data.account_id || '').trim(),
    status: 'offline',
    model: String(data.model || '').trim(),
    android_version: String(data.android_version || '').trim(),
    notes: String(data.notes || '').trim(),
    last_seen: null,
    created_at: nowISO(),
  };
  db.prepare(
    `INSERT INTO devices (id,name,adb_serial,appium_url,tiktok_package,account_id,status,model,android_version,notes,last_seen,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    d.id, d.name, d.adb_serial, d.appium_url, d.tiktok_package, d.account_id,
    d.status, d.model, d.android_version, d.notes, null, d.created_at
  );
  return getDevice(d.id);
}

const DEVICE_FIELDS = [
  'name', 'adb_serial', 'appium_url', 'tiktok_package', 'account_id',
  'status', 'model', 'android_version', 'notes', 'last_seen',
];

export function updateDevice(id, patch) {
  const fields = Object.keys(patch).filter((k) => DEVICE_FIELDS.includes(k));
  if (!fields.length) return getDevice(id);
  const sets = fields.map((f) => `${f} = ?`).join(', ');
  const values = fields.map((f) => patch[f]);
  db.prepare(`UPDATE devices SET ${sets} WHERE id = ?`).run(...values, id);
  return getDevice(id);
}

export function deleteDevice(id) {
  db.prepare("UPDATE tasks SET device_id = '' WHERE device_id = ?").run(id);
  db.prepare('DELETE FROM devices WHERE id = ?').run(id);
}

/* ------------------------------- comments ------------------------------- */
export function listComments() {
  return rows(db.prepare('SELECT * FROM comments ORDER BY created_at DESC').all());
}

export function createComment(data) {
  const c = {
    id: uid(),
    text: String(data.text || '').trim(),
    category: String(data.category || '通用').trim() || '通用',
    used_count: 0,
    created_at: nowISO(),
  };
  if (!c.text) throw new Error('评论内容不能为空');
  db.prepare('INSERT INTO comments (id,text,category,used_count,created_at) VALUES (?,?,?,?,?)')
    .run(c.id, c.text, c.category, 0, c.created_at);
  return c;
}

export function deleteComment(id) {
  db.prepare('DELETE FROM comments WHERE id = ?').run(id);
}

export function bumpCommentUsed(text) {
  db.prepare('UPDATE comments SET used_count = used_count + 1 WHERE text = ?').run(text);
}

/* ------------------------------- settings ------------------------------- */
const DEFAULT_SETTINGS = {
  dry_run: false,
  delay_min: 800,
  delay_max: 2600,
  risk_ack: true,
};

export function getSettings() {
  const rowsAll = rows(db.prepare('SELECT * FROM settings').all());
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rowsAll) {
    try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; }
  }
  return out;
}

export function saveSettings(patch) {
  const upsert = db.prepare(
    'INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  for (const [k, v] of Object.entries(patch)) upsert.run(k, JSON.stringify(v));
  return getSettings();
}

/* --------------------------------- stats -------------------------------- */
export function getOverviewStats() {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayISO = startOfToday.toISOString();

  const accounts = listAccounts();
  const tasks = listTasks();
  const todayRows = rows(
    db.prepare('SELECT type, COUNT(*) AS n FROM actions WHERE created_at >= ? GROUP BY type').all(todayISO)
  );
  const today = { watch: 0, like: 0, comment: 0, favorite: 0 };
  for (const r of todayRows) today[r.type] = Number(r.n);

  const loggedIn = accounts.filter((a) => a.logged_in).length;

  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const start = d.toISOString();
    const end = new Date(d.getTime() + 24 * 3600 * 1000).toISOString();
    const rs = rows(
      db.prepare('SELECT type, COUNT(*) AS n FROM actions WHERE created_at >= ? AND created_at < ? GROUP BY type').all(start, end)
    );
    const point = { date: `${d.getMonth() + 1}/${d.getDate()}`, watch: 0, like: 0, comment: 0 };
    for (const r of rs) point[r.type] = Number(r.n);
    days.push(point);
  }

  const perAccount = accounts.map((a) => {
    const rs = rows(
      db.prepare(
        'SELECT type, COUNT(*) AS n FROM actions WHERE account_id = ? AND created_at >= ? GROUP BY type'
      ).all(a.id, todayISO)
    );
    const o = { watch: 0, like: 0, comment: 0 };
    for (const r of rs) o[r.type] = Number(r.n);
    return { id: a.id, name: a.name, status: a.status, logged_in: a.logged_in, ...o };
  });

  return {
    accounts: { total: accounts.length, logged_in: loggedIn },
    tasks: {
      total: tasks.length,
      running: tasks.filter((t) => t.status === 'running').length,
    },
    today,
    days,
    per_account: perAccount,
  };
}

export default db;
