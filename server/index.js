import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { WebSocketServer } from 'ws';
import {
  listAccounts, getAccount, createAccount, updateAccount, deleteAccount,
  listTasks, getTask, createTask, updateTask, deleteTask,
  listDevices, getDevice, getDeviceByAccount, createDevice, updateDevice, deleteDevice,
  listActions, listComments, createComment, deleteComment,
  getSettings, saveSettings, getOverviewStats, PROFILE_DIR, DATA_DIR, ROOT,
} from './db.js';
import { openLogin, checkLogin, closeBrowser, closeAll, isBrowserOpen } from './automation/manager.js';
import { startTask, stopTask, stopAccountTasks, stopAllTasks, isTaskRunning } from './automation/runner.js';
import { checkAppium } from './automation/appium.js';
import { bus, broadcast } from './events.js';

const PORT = Number(process.env.PORT || 8787);
const app = express();
const server = http.createServer(app);
const execFileAsync = promisify(execFile);

app.use(express.json({ limit: '2mb' }));

function runAdb(args, timeout = 10000) {
  return execFileAsync(process.env.ADB_PATH || 'adb', args, {
    timeout,
    windowsHide: true,
    maxBuffer: 4 * 1024 * 1024,
  });
}

function normalizeTaskPlatform(body) {
  const platform = body.platform === 'android' ? 'android' : 'web';
  body.platform = platform;
  if (platform === 'android') {
    if (!body.account_id || !getAccount(body.account_id)) throw new Error('请选择有效账号');
    const device = (body.device_id && getDevice(body.device_id)) || getDeviceByAccount(body.account_id);
    if (!device) throw new Error('请先在「设备管理」为账号绑定一台安卓设备');
    if (device.account_id && device.account_id !== body.account_id) {
      throw new Error('该安卓设备已绑定其他账号，请先解绑');
    }
    body.device_id = device.id;
  } else {
    body.device_id = '';
  }
}

/* ------------------------------- WebSocket ------------------------------ */
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'hello', ts: Date.now() }));
});
bus.on('event', (payload) => {
  const data = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(data);
  }
});

/* -------------------------------- helpers ------------------------------- */
const wrap = (fn) => (req, res) => {
  Promise.resolve(fn(req, res)).catch((err) => {
    res.status(400).json({ error: err.message || String(err) });
  });
};

function withAccountName(actions) {
  const map = new Map(listAccounts().map((a) => [a.id, a.name]));
  return actions.map((a) => ({ ...a, account_name: map.get(a.account_id) || '未知账号' }));
}

/* ------------------------------- accounts ------------------------------- */
app.get('/api/accounts', wrap(async (req, res) => {
  const accounts = listAccounts().map((a) => ({
    ...a,
    browser_open: isBrowserOpen(a.id),
    running_tasks: listTasks().filter((t) => t.account_id === a.id && isTaskRunning(t.id)).length,
  }));
  res.json(accounts);
}));

app.post('/api/accounts', wrap(async (req, res) => {
  if (!String(req.body?.name || '').trim()) throw new Error('请填写账号名称');
  const acc = createAccount(req.body);
  broadcast({ type: 'accounts_changed', action: 'create', account: acc });
  res.json(acc);
}));

app.patch('/api/accounts/:id', wrap(async (req, res) => {
  const acc = updateAccount(req.params.id, req.body);
  if (!acc) throw new Error('账号不存在');
  broadcast({ type: 'account', account: acc });
  res.json(acc);
}));

app.delete('/api/accounts/:id', wrap(async (req, res) => {
  const acc = getAccount(req.params.id);
  if (!acc) throw new Error('账号不存在');
  await stopAccountTasks(acc.id);
  await closeBrowser(acc.id);
  deleteAccount(acc.id);
  const profile = path.join(PROFILE_DIR, acc.id);
  fs.rm(profile, { recursive: true, force: true }, () => {});
  broadcast({ type: 'accounts_changed', action: 'delete', accountId: acc.id });
  res.json({ ok: true });
}));

app.post('/api/accounts/:id/login', wrap(async (req, res) => {
  const acc = getAccount(req.params.id);
  if (!acc) throw new Error('账号不存在');
  await openLogin(acc.id);
  res.json({ ok: true, opened: true });
}));

app.post('/api/accounts/:id/check', wrap(async (req, res) => {
  const acc = await checkLogin(req.params.id);
  res.json(acc);
}));

app.post('/api/accounts/:id/close', wrap(async (req, res) => {
  await closeBrowser(req.params.id);
  res.json({ ok: true });
}));

/* -------------------------------- devices ------------------------------- */
app.get('/api/devices', wrap(async (req, res) => {
  const accounts = new Map(listAccounts().map((a) => [a.id, a.name]));
  res.json(listDevices().map((d) => ({
    ...d,
    account_name: accounts.get(d.account_id) || '',
    running_tasks: listTasks().filter((t) => t.device_id === d.id && isTaskRunning(t.id)).length,
  })));
}));

app.post('/api/devices', wrap(async (req, res) => {
  const body = req.body || {};
  if (!String(body.name || '').trim()) throw new Error('请填写设备名称');
  const device = createDevice(body);
  broadcast({ type: 'devices_changed' });
  res.json(device);
}));

app.patch('/api/devices/:id', wrap(async (req, res) => {
  const device = getDevice(req.params.id);
  if (!device) throw new Error('设备不存在');
  const updated = updateDevice(req.params.id, req.body || {});
  broadcast({ type: 'devices_changed' });
  res.json(updated);
}));

app.delete('/api/devices/:id', wrap(async (req, res) => {
  const device = getDevice(req.params.id);
  if (!device) throw new Error('设备不存在');
  if (listTasks().some((t) => t.device_id === device.id && isTaskRunning(t.id))) {
    throw new Error('该设备有任务运行中，请先停止任务');
  }
  deleteDevice(device.id);
  broadcast({ type: 'devices_changed' });
  res.json({ ok: true });
}));

app.post('/api/devices/scan', wrap(async (req, res) => {
  let stdout = '';
  try {
    ({ stdout } = await runAdb(['devices', '-l']));
  } catch (err) {
    throw new Error(`未检测到 adb 命令：${String(err.message || err).split('\n')[0]}。请安装 Android Platform Tools 并将 adb 加入 PATH`);
  }
  const devices = stdout
    .split('\n')
    .slice(1)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [serial, state, ...rest] = line.split(/\s+/);
      const info = {};
      for (const part of rest) {
        const i = part.indexOf(':');
        if (i > 0) info[part.slice(0, i)] = part.slice(i + 1);
      }
      return { serial, state, model: (info.model || '').replace(/_/g, ' '), device: info.device || '' };
    })
    .filter((d) => d.serial);
  res.json({ devices });
}));

app.post('/api/devices/:id/probe', wrap(async (req, res) => {
  const device = getDevice(req.params.id);
  if (!device) throw new Error('设备不存在');

  const patch = { last_seen: new Date().toISOString() };
  const result = {
    adb: { ok: false, error: '' },
    appium: { ok: false, error: '' },
    package_installed: null,
  };

  if (!device.adb_serial) {
    result.adb.error = '未填写 ADB 序列号';
  } else {
    try {
      const model = (await runAdb(['-s', device.adb_serial, 'shell', 'getprop', 'ro.product.model'])).stdout.trim();
      const version = (await runAdb(['-s', device.adb_serial, 'shell', 'getprop', 'ro.build.version.release'])).stdout.trim();
      const pkgs = (await runAdb(['-s', device.adb_serial, 'shell', 'pm', 'list', 'packages', device.tiktok_package])).stdout;
      result.adb = { ok: true, model, android_version: version };
      result.package_installed = pkgs.includes(device.tiktok_package);
      patch.model = model;
      patch.android_version = version;
    } catch (err) {
      result.adb.error = `ADB 检测失败：${String(err.message || err).split('\n')[0]}`;
    }
  }

  const appium = await checkAppium(device.appium_url);
  result.appium = appium.ok ? { ok: true, info: appium.info } : { ok: false, error: appium.error };
  patch.status = result.adb.ok && result.appium.ok ? 'online' : 'offline';

  const updated = updateDevice(device.id, patch);
  broadcast({ type: 'devices_changed' });
  res.json({ device: updated, ...result });
}));

/* -------------------------------- tasks --------------------------------- */
app.get('/api/tasks', wrap(async (req, res) => {
  const accounts = new Map(listAccounts().map((a) => [a.id, a]));
  const devices = new Map(listDevices().map((d) => [d.id, d.name]));
  const tasks = listTasks().map((t) => ({
    ...t,
    account_name: accounts.get(t.account_id)?.name || '未知账号',
    device_name: devices.get(t.device_id) || '',
    running: isTaskRunning(t.id),
  }));
  res.json(tasks);
}));

app.post('/api/tasks', wrap(async (req, res) => {
  const body = req.body || {};
  if (!body.account_id || !getAccount(body.account_id)) throw new Error('请选择有效账号');
  if (!String(body.name || '').trim()) throw new Error('请填写任务名称');
  if (body.source_type !== 'foryou' && !String(body.source_value || '').trim()) {
    throw new Error('请填写关键词或话题标签');
  }
  if (Number(body.watch_min) > Number(body.watch_max)) throw new Error('最短观看时长不能大于最长观看时长');
  normalizeTaskPlatform(body);
  const task = createTask(body);
  broadcast({ type: 'tasks_changed' });
  res.json(task);
}));

app.patch('/api/tasks/:id', wrap(async (req, res) => {
  if (isTaskRunning(req.params.id)) throw new Error('任务运行中，请先停止后再修改');
  const existing = getTask(req.params.id);
  if (!existing) throw new Error('任务不存在');
  const merged = { ...existing, ...(req.body || {}) };
  normalizeTaskPlatform(merged);
  const task = updateTask(req.params.id, {
    ...(req.body || {}),
    platform: merged.platform,
    device_id: merged.device_id,
  });
  broadcast({ type: 'tasks_changed' });
  res.json(task);
}));

app.delete('/api/tasks/:id', wrap(async (req, res) => {
  await stopTask(req.params.id);
  deleteTask(req.params.id);
  broadcast({ type: 'tasks_changed' });
  res.json({ ok: true });
}));

app.post('/api/tasks/:id/start', wrap(async (req, res) => {
  await startTask(req.params.id);
  broadcast({ type: 'tasks_changed' });
  res.json({ ok: true });
}));

app.post('/api/tasks/:id/stop', wrap(async (req, res) => {
  await stopTask(req.params.id);
  broadcast({ type: 'tasks_changed' });
  res.json({ ok: true });
}));

/* ------------------------------- actions -------------------------------- */
app.get('/api/actions', wrap(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 1000);
  const actions = listActions({
    account_id: req.query.account_id || undefined,
    type: req.query.type || undefined,
    limit,
    since: req.query.since || undefined,
  });
  res.json(withAccountName(actions));
}));

/* ------------------------------- comments ------------------------------- */
app.get('/api/comments', wrap(async (req, res) => res.json(listComments())));

app.post('/api/comments', wrap(async (req, res) => {
  const { text, category, texts } = req.body || {};
  if (Array.isArray(texts)) {
    const created = texts
      .map((t) => String(t || '').trim())
      .filter(Boolean)
      .map((t) => createComment({ text: t, category }));
    broadcast({ type: 'comments_changed' });
    return res.json(created);
  }
  const c = createComment({ text, category });
  broadcast({ type: 'comments_changed' });
  res.json(c);
}));

app.delete('/api/comments/:id', wrap(async (req, res) => {
  deleteComment(req.params.id);
  broadcast({ type: 'comments_changed' });
  res.json({ ok: true });
}));

/* -------------------------------- stats --------------------------------- */
app.get('/api/stats/overview', wrap(async (req, res) => res.json(getOverviewStats())));

app.get('/api/stats/insights', wrap(async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days) || 7, 1), 90);
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - (days - 1));
  const actions = listActions({ limit: 100000, since: since.toISOString() });
  const accounts = listAccounts();

  const daily = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    daily.push({ key, date: `${d.getMonth() + 1}/${d.getDate()}`, watch: 0, like: 0, comment: 0 });
  }
  const dayMap = new Map(daily.map((d) => [d.key, d]));

  const byAccount = new Map(
    accounts.map((a) => [a.id, { id: a.id, name: a.name, status: a.status, logged_in: a.logged_in, watch: 0, like: 0, comment: 0 }])
  );
  const videoMap = new Map();
  const hourly = Array.from({ length: 24 }, () => 0);
  const typeCount = { watch: 0, like: 0, comment: 0, favorite: 0 };

  for (const a of actions) {
    const day = dayMap.get(a.created_at.slice(0, 10));
    if (day && typeCount[a.type] !== undefined) day[a.type] += 1;
    if (typeCount[a.type] !== undefined) typeCount[a.type] += 1;
    const acc = byAccount.get(a.account_id);
    if (acc && typeCount[a.type] !== undefined) acc[a.type] += 1;
    const hour = new Date(a.created_at).getHours();
    hourly[hour] += 1;

    if (a.type === 'like' || a.type === 'comment') {
      const key = a.video_url || a.video_title || a.id;
      const v = videoMap.get(key) || {
        url: a.video_url,
        title: a.video_title || '未命名视频',
        likes: 0,
        comments: 0,
        account_name: byAccount.get(a.account_id)?.name || '',
      };
      if (a.type === 'like') v.likes += 1;
      else v.comments += 1;
      videoMap.set(key, v);
    }
  }

  const accountStats = [...byAccount.values()].map((a) => ({
    ...a,
    engagement: a.like + a.comment,
    comment_rate: a.watch ? Math.round(((a.like + a.comment) / a.watch) * 1000) / 10 : 0,
  }));

  res.json({
    days,
    daily,
    accounts: accountStats,
    types: [
      { name: '观看', key: 'watch', value: typeCount.watch },
      { name: '点赞', key: 'like', value: typeCount.like },
      { name: '评论', key: 'comment', value: typeCount.comment },
    ],
    hourly,
    top_videos: [...videoMap.values()].sort((a, b) => b.likes + b.comments - (a.likes + a.comments)).slice(0, 8),
  });
}));

/* ------------------------------- settings -------------------------------- */
app.get('/api/settings', wrap(async (req, res) => res.json(getSettings())));

app.put('/api/settings', wrap(async (req, res) => {
  const s = saveSettings(req.body || {});
  broadcast({ type: 'settings_changed', settings: s });
  res.json(s);
}));

/* -------------------------------- system -------------------------------- */
app.get('/api/system', wrap(async (req, res) => {
  let browserInstalled = false;
  let browserPath = '';
  try {
    const { chromium } = await import('playwright');
    browserPath = chromium.executablePath();
    browserInstalled = !!browserPath && fs.existsSync(browserPath);
  } catch { /* ignore */ }
  res.json({
    version: '1.0.0',
    node: process.version,
    platform: process.platform,
    browser_installed: browserInstalled,
    browser_path: browserPath,
    data_dir: DATA_DIR,
    port: PORT,
  });
}));

app.get('/api/health', (req, res) => res.json({ ok: true, ts: Date.now() }));

/* ----------------------------- static files ----------------------------- */
const dist = path.join(ROOT, 'web', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
    res.sendFile(path.join(dist, 'index.html'));
  });
}

/* -------------------------------- startup -------------------------------- */
listTasks().forEach((t) => {
  if (t.status !== 'idle') updateTask(t.id, { status: 'idle' });
});
listAccounts().forEach((a) => {
  if (a.status === 'running') updateAccount(a.id, { status: a.logged_in ? 'ready' : 'offline' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  TokMatrix 控制台已启动: http://localhost:${PORT}`);
  console.log(`  数据目录: ${DATA_DIR}`);
  if (!fs.existsSync(dist)) {
    console.log('  提示: web/dist 不存在，请运行 npm run build 或使用 npm run dev\n');
  }
});

async function shutdown() {
  await stopAllTasks().catch(() => {});
  await closeAll().catch(() => {});
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

export { app, server };
