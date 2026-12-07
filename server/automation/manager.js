import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { getAccount, updateAccount, PROFILE_DIR } from '../db.js';
import { parseProxy, COOKIE_NAMES } from './selectors.js';
import { broadcast, log } from '../events.js';

const sessions = new Map(); // accountId -> { context, page, headless, watcher }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function hasSessionCookie(cookies) {
  return cookies.some((c) => COOKIE_NAMES.includes(c.name) && c.value && c.value.length > 8);
}

async function readLoginState(context) {
  try {
    const cookies = await context.cookies('https://www.tiktok.com');
    return hasSessionCookie(cookies);
  } catch {
    return false;
  }
}

function markOffline(accountId) {
  const account = getAccount(accountId);
  if (!account) return;
  const updated = updateAccount(accountId, {
    status: account.logged_in ? 'ready' : 'offline',
  });
  broadcast({ type: 'account', account: updated });
}

export function isBrowserOpen(accountId) {
  return sessions.has(accountId);
}

export async function ensureSession(accountId, { headless = false } = {}) {
  const existing = sessions.get(accountId);
  if (existing) return existing;

  const account = getAccount(accountId);
  if (!account) throw new Error('账号不存在');

  const profileDir = path.join(PROFILE_DIR, accountId);
  fs.mkdirSync(profileDir, { recursive: true });

  let context;
  try {
    context = await chromium.launchPersistentContext(profileDir, {
      headless,
      channel: 'chromium',
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      args: ['--disable-blink-features=AutomationControlled', '--no-first-run'],
      proxy: parseProxy(account.proxy),
    });
  } catch (err) {
    const message = String(err?.message || '');
    if (/Executable doesn't exist|Failed to launch|browserType\.launch|ENOENT/i.test(message)) {
      throw new Error('未找到可用的 Chromium 浏览器，请先在项目目录运行 npm run setup:browser 安装');
    }
    throw new Error(`浏览器启动失败：${message.split('\n')[0]}`);
  }
  const page = context.pages()[0] || (await context.newPage());

  const session = { context, page, headless, watcher: null };
  sessions.set(accountId, session);

  context.on('close', () => {
    const s = sessions.get(accountId);
    if (s?.watcher) clearInterval(s.watcher);
    sessions.delete(accountId);
    markOffline(accountId);
    broadcast({ type: 'browser', accountId, open: false });
  });

  return session;
}

export async function openLogin(accountId) {
  if (sessions.has(accountId)) {
    const s = sessions.get(accountId);
    await s.context.close().catch(() => {});
    sessions.delete(accountId);
  }

  const session = await ensureSession(accountId, { headless: false });
  const { context, page } = session;

  await page.goto('https://www.tiktok.com/login', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  log(null, '已打开 TikTok 登录页，请在浏览器窗口中扫码或输入账号密码完成登录', 'info');
  broadcast({ type: 'browser', accountId, open: true });

  if (session.watcher) clearInterval(session.watcher);
  const startedAt = Date.now();

  session.watcher = setInterval(async () => {
    if (!sessions.has(accountId)) return;
    const loggedIn = await readLoginState(context);
    if (loggedIn) {
      clearInterval(session.watcher);
      session.watcher = null;
      const updated = updateAccount(accountId, {
        logged_in: 1,
        status: 'ready',
        last_login_at: new Date().toISOString(),
        last_check_at: new Date().toISOString(),
      });
      broadcast({ type: 'account', account: updated });
      broadcast({ type: 'toast', level: 'success', message: `账号「${updated.name}」登录成功` });
    } else if (Date.now() - startedAt > 10 * 60 * 1000) {
      clearInterval(session.watcher);
      session.watcher = null;
      log(null, '登录等待超时（10 分钟），请重新点击「登录」', 'warn');
    }
  }, 2500);

  return { opened: true };
}

export async function checkLogin(accountId) {
  const account = getAccount(accountId);
  if (!account) throw new Error('账号不存在');

  let session = sessions.get(accountId);
  let temp = false;
  try {
    if (!session) {
      session = await ensureSession(accountId, { headless: true });
      temp = true;
    }
    const loggedIn = await readLoginState(session.context);
    const patch = {
      logged_in: loggedIn ? 1 : 0,
      last_check_at: new Date().toISOString(),
      status: account.status === 'running' ? 'running' : loggedIn ? 'ready' : 'offline',
    };
    if (loggedIn && !account.last_login_at) patch.last_login_at = new Date().toISOString();
    const updated = updateAccount(accountId, patch);
    broadcast({ type: 'account', account: updated });
    return updated;
  } finally {
    if (temp && session) {
      await session.context.close().catch(() => {});
      sessions.delete(accountId);
    }
  }
}

export async function closeBrowser(accountId) {
  const session = sessions.get(accountId);
  if (!session) return;
  if (session.watcher) clearInterval(session.watcher);
  await session.context.close().catch(() => {});
  sessions.delete(accountId);
  markOffline(accountId);
  broadcast({ type: 'browser', accountId, open: false });
}

export async function closeAll() {
  for (const id of [...sessions.keys()]) {
    await closeBrowser(id);
  }
}

export async function waitForLogin(accountId, timeoutMs = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const acc = getAccount(accountId);
    if (acc?.logged_in) return true;
    await sleep(500);
  }
  return !!getAccount(accountId)?.logged_in;
}
