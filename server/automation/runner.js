import {
  getAccount, getTask, updateAccount, updateTask, addAction,
  countActionsSince, getSettings, listComments, bumpCommentUsed, hasAction,
  getDevice, getDeviceByAccount, updateDevice,
} from '../db.js';
import { ensureSession, closeBrowser } from './manager.js';
import { SELECTORS } from './selectors.js';
import { MOBILE_SELECTORS } from './mobile-selectors.js';
import { AppiumClient, checkAppium } from './appium.js';
import { sleep, randInt, chance, pick, humanType, short } from './human.js';
import { broadcast, log as busLog } from '../events.js';

const runners = new Map();

const SOURCE_LABEL = {
  foryou: '推荐页',
  keyword: '关键词搜索',
  hashtag: '话题标签',
};

function todayStartISO() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function buildUrl(task) {
  if (task.source_type === 'keyword') {
    return `https://www.tiktok.com/search?q=${encodeURIComponent(task.source_value || '')}`;
  }
  if (task.source_type === 'hashtag') {
    return `https://www.tiktok.com/tag/${encodeURIComponent(String(task.source_value || '').replace(/^#/, ''))}`;
  }
  return 'https://www.tiktok.com/foryou';
}

async function firstVisible(page, selectors) {
  for (const sel of selectors) {
    const loc = page.locator(sel).first();
    if (await loc.isVisible().catch(() => false)) return loc;
  }
  return null;
}

async function clickInRail(page, selectors, box, { skipIfPressed = false } = {}) {
  for (const sel of selectors) {
    const loc = page.locator(sel);
    const n = await loc.count().catch(() => 0);
    for (let i = 0; i < Math.min(n, 20); i++) {
      const el = loc.nth(i);
      if (!(await el.isVisible().catch(() => false))) continue;
      const b = await el.boundingBox().catch(() => null);
      if (!b) continue;
      const sameRail = Math.abs(b.y + b.height / 2 - (box.y + box.height / 2)) < box.height / 2 + 80;
      if (!sameRail) continue;
      if (skipIfPressed) {
        const pressed = await el.evaluate((node) => {
          const label = node.getAttribute('aria-label') || '';
          if (node.getAttribute('aria-pressed') === 'true') return true;
          if (/unlike|取消点赞|已点赞/i.test(label)) return true;
          const color = getComputedStyle(node).color.replace(/\s/g, '');
          return color === 'rgb(254,44,85)' || color === 'rgb(255,59,92)' || color === '#fe2c55';
        }).catch(() => false);
        if (pressed) return 'already';
      }
      try {
        await el.click({ timeout: 3000, delay: randInt(30, 120) });
        return true;
      } catch {
        try {
          await el.locator('xpath=..').click({ timeout: 2000 });
          return true;
        } catch { /* try next */ }
      }
    }
  }
  return false;
}

class TaskRunner {
  constructor(task, account, settings, device = null) {
    this.task = task;
    this.account = account;
    this.settings = settings;
    this.device = device;
    this.running = false;
    this.startedAt = 0;
    this.startedISO = null;
    this.counts = { watch: 0, like: 0, comment: 0 };
    this.session = null;
    this.mobile = null;
    this.seen = new Set();
    this.commentPool = this.resolveCommentPool();
    this.errors = 0;
  }

  resolveCommentPool() {
    const pool = (this.task.comment_pool || []).filter(Boolean);
    if (pool.length) return pool;
    return listComments().map((c) => c.text).filter(Boolean);
  }

  log(message, level = 'info') {
    busLog(this.task.id, message, level);
  }

  emitProgress(status = this.running ? 'running' : 'idle', note = '') {
    broadcast({
      type: 'task_progress',
      taskId: this.task.id,
      accountId: this.account.id,
      status,
      note,
      counts: { ...this.counts },
      elapsedSec: this.startedAt ? Math.floor((Date.now() - this.startedAt) / 1000) : 0,
    });
  }

  async wait(ms) {
    const end = Date.now() + ms;
    while (this.running && Date.now() < end) {
      await sleep(Math.min(400, Math.max(0, end - Date.now())));
    }
    return this.running;
  }

  overLimits() {
    if (this.counts.watch >= this.task.daily_watch_limit) return '今日观看已达上限';
    const minutes = (Date.now() - this.startedAt) / 60000;
    if (minutes >= this.task.max_minutes) return '已达到单次最大运行时长';
    return null;
  }

  record(type, video, commentText = '') {
    addAction({
      account_id: this.account.id,
      task_id: this.task.id,
      type,
      video_url: video.url,
      video_title: video.title,
      comment_text: commentText,
    });
    this.counts[type] = (this.counts[type] || 0) + 1;
    this.emitProgress();
  }

  async start() {
    const { task, account, settings } = this;
    this.running = true;
    this.startedAt = Date.now();
    this.startedISO = new Date().toISOString();

    const since = todayStartISO();
    this.counts = {
      watch: countActionsSince(account.id, 'watch', since),
      like: countActionsSince(account.id, 'like', since),
      comment: countActionsSince(account.id, 'comment', since),
    };

    updateTask(task.id, { status: 'running' });
    updateAccount(account.id, { status: 'running' });

    const target = SOURCE_LABEL[task.source_type] || '推荐页';
    const targetDetail = task.source_value ? `「${task.source_value}」` : '';
    const platformLabel = task.platform === 'android' ? `安卓真机 · ${this.device?.name || '未绑定设备'}` : '网页浏览器';
    this.log(`任务启动：${platformLabel}｜${target}${targetDetail}｜观看 ${task.watch_min}-${task.watch_max}s｜点赞 ${task.like_rate}%｜评论 ${task.comment_rate}%`, 'success');
    if (settings.dry_run) this.log('当前为模拟模式，不会真正操作 TikTok，仅用于演示与调试', 'warn');

    broadcast({ type: 'task_status', taskId: task.id, status: 'running' });
    this.emitProgress();

    try {
      if (settings.dry_run) {
        await this.runSimulation();
      } else if (task.platform === 'android') {
        await this.runRealAndroid();
      } else {
        await this.runReal();
      }
      if (this.running) this.log('任务已结束', 'success');
    } catch (err) {
      this.log(`任务异常终止：${err.message}`, 'error');
    } finally {
      this.running = false;
      updateTask(task.id, { status: 'idle' });
      const acc = getAccount(account.id);
      updateAccount(account.id, { status: acc?.logged_in ? 'ready' : 'offline' });
      if (this.mobile) {
        await this.mobile.deleteSession().catch(() => {});
        this.mobile = null;
      }
      if (this.device) {
        updateDevice(this.device.id, { status: 'online', last_seen: new Date().toISOString() });
        broadcast({ type: 'devices_changed' });
      }
      if (this.session) {
        await closeBrowser(account.id).catch(() => {});
        this.session = null;
      }
      this.log(
        `本次运行结束：观看 ${this.counts.watch} · 点赞 ${this.counts.like} · 评论 ${this.counts.comment}`,
        'info'
      );
      broadcast({ type: 'task_status', taskId: task.id, status: 'idle', counts: { ...this.counts } });
      this.emitProgress('idle');
      runners.delete(task.id);
    }
  }

  async stop(reason = '手动停止') {
    if (!this.running) return;
    this.log(`正在停止任务（${reason}）…`, 'warn');
    this.running = false;
  }

  /* ------------------------------ 真实运行 ------------------------------ */
  async runReal() {
    const { task, account } = this;
    if (!account.logged_in) {
      throw new Error('账号未登录，请先在「账号矩阵」中点击登录并完成 TikTok 登录');
    }

    this.log('正在启动浏览器环境…', 'info');
    const session = await ensureSession(account.id, { headless: !!task.headless });
    this.session = session;
    const { page } = session;

    this.log(`正在打开 ${buildUrl(task)}`, 'info');
    await page.goto(buildUrl(task), { waitUntil: 'domcontentloaded', timeout: 90000 });
    await sleep(randInt(2500, 5000));

    if (page.url().includes('/login')) {
      throw new Error('TikTok 要求重新登录，请回到账号矩阵重新登录');
    }

    const limitError = this.overLimits();
    if (limitError) {
      this.log(limitError, 'warn');
      return;
    }

    while (this.running) {
      const stopReason = this.overLimits();
      if (stopReason) {
        this.log(stopReason + '，任务结束', 'warn');
        break;
      }

      let video = null;
      try {
        video = await this.locateVideo(page);
      } catch { /* ignore */ }

      if (!video) {
        this.errors++;
        this.log('未定位到视频，尝试继续下滑', 'warn');
        if (this.errors >= 6) throw new Error('连续多次未找到视频，请检查页面是否正常加载或选择器是否失效');
        await this.nextVideo(page);
        if (!(await this.wait(randInt(1500, 3000)))) break;
        continue;
      }
      this.errors = 0;

      const watchSec = randInt(task.watch_min, task.watch_max);
      this.log(`观看《${short(video.title, 36) || '视频'}》 ${watchSec}s`, 'watch');
      if (!(await this.wait(watchSec * 1000))) break;

      this.record('watch', video);

      if (chance(task.like_rate) && this.counts.like < task.daily_like_limit) {
        const videoKey = video.url && video.url.includes('/video/') ? video.url : '';
        if (videoKey && hasAction(account.id, 'like', videoKey)) {
          this.log('该视频此前已点过赞，跳过', 'info');
        } else {
          const likeResult = await clickInRail(page, SELECTORS.like, video.box, { skipIfPressed: true });
          if (likeResult === 'already') {
            this.log('该视频已经点过赞，跳过', 'info');
          } else if (likeResult) {
            this.record('like', video);
            this.log(`已点赞《${short(video.title, 30) || '视频'}》`, 'action');
          } else {
            this.log('未找到点赞按钮，跳过（TikTok 页面结构可能已更新）', 'warn');
          }
        }
        if (!(await this.wait(randInt(800, 2200)))) break;
      }

      if (chance(task.comment_rate) && task.auto_comment && this.counts.comment < task.daily_comment_limit) {
        const ok = await this.postComment(page, video);
        if (!ok) this.log('评论未发送成功，跳过', 'warn');
        if (!(await this.wait(randInt(1500, 3500)))) break;
      }

      await this.nextVideo(page);
      if (!(await this.wait(randInt(this.settings.delay_min || 800, this.settings.delay_max || 2600)))) break;
    }
  }

  /* ---------------------------- 安卓真机运行 ---------------------------- */
  async runRealAndroid() {
    const { task, device } = this;
    if (!device) throw new Error('未绑定安卓设备');
    if (!device.adb_serial) throw new Error('设备未填写 ADB 序列号');

    this.log(`连接 Appium ${device.appium_url}（设备：${device.name} / ${device.adb_serial}）`, 'info');
    const client = new AppiumClient(device.appium_url);
    this.mobile = client;

    await client.createSession({
      platformName: 'Android',
      'appium:automationName': 'UiAutomator2',
      'appium:udid': device.adb_serial,
      'appium:deviceName': device.model || device.name || 'Android',
      'appium:noReset': true,
      'appium:newCommandTimeout': 300,
      'appium:autoGrantPermissions': true,
    });
    this.log('Appium 会话已建立', 'success');
    updateDevice(device.id, { status: 'busy', last_seen: new Date().toISOString() });
    broadcast({ type: 'devices_changed' });

    const pkg = device.tiktok_package || 'com.zhiliaoapp.musically';
    await client.activateApp(pkg);
    this.log(`已启动 TikTok（${pkg}）`, 'info');
    await sleep(randInt(3500, 6000));

    if (task.source_type !== 'foryou') {
      const ok = await this.navigateMobileSource(client, task);
      if (!ok) this.log('未能进入搜索页，将在当前推荐页继续运行', 'warn');
      await sleep(randInt(2500, 4500));
    }

    const { width, height } = await client.getWindowRect();
    this.log(`屏幕尺寸 ${width}x${height}`, 'info');

    while (this.running) {
      const stopReason = this.overLimits();
      if (stopReason) {
        this.log(stopReason + '，任务结束', 'warn');
        break;
      }

      const video = {
        url: `android://${device.id}/${Date.now()}`,
        title: `${SOURCE_LABEL[task.source_type] || '推荐页'}视频`,
        box: { x: 0, y: 0, width, height },
      };

      const watchSec = randInt(task.watch_min, task.watch_max);
      this.log(`观看视频 ${watchSec}s`, 'watch');
      if (!(await this.wait(watchSec * 1000))) break;
      this.record('watch', video);

      if (chance(task.like_rate) && this.counts.like < task.daily_like_limit) {
        const ok = await this.tapMobile(client, 'like');
        if (ok) {
          this.record('like', video);
          this.log('已点赞当前视频', 'action');
        } else {
          this.log('未定位到点赞按钮，跳过（如持续出现请校准安卓选择器）', 'warn');
        }
        if (!(await this.wait(randInt(800, 2200)))) break;
      }

      if (chance(task.comment_rate) && task.auto_comment && this.counts.comment < task.daily_comment_limit) {
        const ok = await this.commentMobile(client, video);
        if (!ok) this.log('评论未发送成功，跳过', 'warn');
        if (!(await this.wait(randInt(1500, 3500)))) break;
      }

      await client.swipe(width / 2, height * 0.75, width / 2, height * 0.25, 320);
      if (!(await this.wait(randInt(this.settings.delay_min || 800, this.settings.delay_max || 2600)))) break;
    }
  }

  async tapMobile(client, kind) {
    const el = await client.findFirst(MOBILE_SELECTORS[kind]);
    if (!el) return false;
    try {
      await client.click(el);
      return true;
    } catch {
      return false;
    }
  }

  async commentMobile(client, video) {
    const text = pick(this.commentPool);
    if (!text) {
      this.log('评论库为空，已跳过评论。请先在「互动运营 → 评论素材库」添加内容', 'warn');
      return false;
    }

    if (!(await this.tapMobile(client, 'comment'))) return false;
    await sleep(randInt(900, 1600));

    const input = await client.findFirst(MOBILE_SELECTORS.commentInput);
    if (!input) {
      await client.pressKey(4).catch(() => {});
      return false;
    }

    try {
      await client.click(input);
      await client.sendKeys(input, text);
      await sleep(randInt(400, 900));
      const submit = await client.findFirst(MOBILE_SELECTORS.commentSubmit);
      if (submit) await client.click(submit);
      else await client.pressKey(66);
      await sleep(randInt(900, 1600));
    } catch {
      return false;
    }

    this.record('comment', video, text);
    bumpCommentUsed(text);
    this.log(`已评论：${text}`, 'action');
    await client.pressKey(4).catch(() => {});
    return true;
  }

  async navigateMobileSource(client, task) {
    const tab = await client.findFirst(MOBILE_SELECTORS.searchTab);
    if (!tab) return false;
    try { await client.click(tab); } catch { return false; }
    await sleep(randInt(1200, 2000));

    const input = await client.findFirst(MOBILE_SELECTORS.searchInput);
    if (!input) return false;
    try {
      await client.click(input);
      const query = task.source_type === 'hashtag'
        ? `#${String(task.source_value || '').replace(/^#/, '')}`
        : String(task.source_value || '');
      await client.sendKeys(input, query);
      await sleep(randInt(400, 900));
      await client.pressKey(66);
      await sleep(randInt(2500, 4000));
      return true;
    } catch {
      return false;
    }
  }

  async locateVideo(page) {
    return page.evaluate(() => {
      const vids = [...document.querySelectorAll('video')].filter((v) => {
        const r = v.getBoundingClientRect();
        return r.width > 160 && r.height > 160 && r.bottom > 10 && r.top < innerHeight - 10;
      });
      if (!vids.length) return null;
      const cy = innerHeight / 2;
      vids.sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return Math.abs(ra.top + ra.height / 2 - cy) - Math.abs(rb.top + rb.height / 2 - cy);
      });
      const v = vids[0];
      const r = v.getBoundingClientRect();
      let el = v;
      let link = null;
      let descEl = null;
      for (let i = 0; i < 10 && el; i++) {
        if (!link) {
          const a = el.querySelector?.('a[href*="/video/"]');
          if (a) link = a;
        }
        if (!descEl) {
          const d = el.querySelector?.(
            '[data-e2e="browse-video-desc"],[data-e2e="search-card-desc"],[data-e2e="video-desc"]'
          );
          if (d) descEl = d;
        }
        el = el.parentElement;
      }
      const title = (descEl?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      return {
        url: link?.href || location.href,
        title,
        box: { x: r.x, y: r.y, width: r.width, height: r.height },
      };
    });
  }

  async postComment(page, video) {
    const text = pick(this.commentPool);
    if (!text) {
      this.log('评论库为空，已跳过评论。请先在「互动记录 → 评论素材库」添加内容', 'warn');
      return false;
    }
    if (this.seen.has(`c:${video.url}`)) return false;
    if (video.url && video.url.includes('/video/') && hasAction(this.account.id, 'comment', video.url)) {
      this.log('该视频此前已评论过，跳过', 'info');
      return false;
    }

    const opened = await clickInRail(page, SELECTORS.comment, video.box);
    if (!opened) return false;
    await sleep(randInt(800, 1600));

    const input = await firstVisible(page, SELECTORS.commentInput);
    if (!input) {
      await page.keyboard.press('Escape').catch(() => {});
      return false;
    }

    try {
      await input.click({ timeout: 3000 });
      await humanType(input, text, 70);
      await sleep(randInt(250, 700));
      await page.keyboard.press('Enter');
      await sleep(randInt(700, 1300));
      const remaining = await input.evaluate((el) => (el.innerText || '').trim()).catch(() => '');
      if (remaining) {
        const submit = await firstVisible(page, SELECTORS.commentSubmit);
        if (submit) {
          await submit.click({ timeout: 3000 }).catch(() => {});
          await sleep(randInt(600, 1200));
        }
      }
      await page.keyboard.press('Escape').catch(() => {});
    } catch {
      return false;
    }

    this.seen.add(`c:${video.url}`);
    this.record('comment', video, text);
    bumpCommentUsed(text);
    this.log(`已评论：${text}`, 'action');
    return true;
  }

  async nextVideo(page) {
    const sig = () =>
      page.evaluate(() => {
        let total = window.scrollY || 0;
        const els = [...document.querySelectorAll('div')].slice(0, 1400);
        for (const e of els) if (e.scrollTop > 0) total += e.scrollTop;
        return total;
      }).catch(() => 0);

    const before = await sig();
    await page.keyboard.press('ArrowDown').catch(() => {});
    await sleep(1100);
    const after = await sig();
    if (Math.abs(after - before) < 30) {
      const vp = await page.evaluate(() => ({ w: innerWidth, h: innerHeight })).catch(() => ({ w: 1200, h: 800 }));
      await page.mouse.move(vp.w / 2, vp.h / 2).catch(() => {});
      await page.mouse.wheel(0, Math.round(vp.h * 0.9)).catch(() => {});
      await sleep(1100);
    }
  }

  /* ------------------------------ 模拟运行 ------------------------------ */
  async runSimulation() {
    const { task } = this;
    const topics = {
      keyword: task.source_value || '热门内容',
      hashtag: task.source_value ? `#${task.source_value}` : '#foryou',
      foryou: '推荐流',
    };
    const topic = topics[task.source_type] || '推荐流';
    const demoAuthors = ['luna.studio', 'daily.fit', 'pet.diary', 'foodie.lab', 'travel.note', 'tech.geek'];
    let i = 0;

    while (this.running) {
      const stopReason = this.overLimits();
      if (stopReason) {
        this.log(stopReason + '，模拟结束', 'warn');
        break;
      }
      if (!(await this.wait(randInt(900, 1600)))) break;

      i++;
      const video = {
        url: `https://www.tiktok.com/@${pick(demoAuthors)}/video/${Date.now()}${i}`,
        title: `[模拟] ${topic} 相关内容 #${i}`,
        box: { x: 400, y: 100, width: 500, height: 700 },
      };

      this.log(`[模拟] 正在观看 ${topic} 视频 #${i}`, 'watch');
      if (!(await this.wait(randInt(1200, 2600)))) break;
      this.record('watch', video);

      if (chance(task.like_rate) && this.counts.like < task.daily_like_limit) {
        this.record('like', video);
        this.log(`[模拟] 已点赞视频 #${i}`, 'action');
        if (!(await this.wait(randInt(300, 700)))) break;
      }

      if (chance(task.comment_rate) && task.auto_comment && this.counts.comment < task.daily_comment_limit) {
        const text = pick(this.commentPool);
        if (text) {
          this.record('comment', video, text);
          this.log(`[模拟] 已评论：${text}`, 'action');
          bumpCommentUsed(text);
        } else {
          this.log('评论库为空，自动评论已跳过', 'warn');
        }
        if (!(await this.wait(randInt(300, 700)))) break;
      }
    }
  }
}

export function isTaskRunning(taskId) {
  return runners.has(taskId);
}

export async function startTask(taskId) {
  if (runners.has(taskId)) throw new Error('该任务已在运行中');
  const task = getTask(taskId);
  if (!task) throw new Error('任务不存在');
  const account = getAccount(task.account_id);
  if (!account) throw new Error('任务关联的账号不存在');
  if ([...runners.values()].some((r) => r.account.id === account.id)) {
    throw new Error('该账号已有任务在运行，请先停止后再启动新任务');
  }

  const settings = getSettings();
  if (!settings.dry_run && !settings.risk_ack) {
    throw new Error('请先在「设置」中阅读并确认合规提示后再启动真实自动化');
  }

  let device = null;
  if (task.platform === 'android') {
    device = (task.device_id && getDevice(task.device_id)) || getDeviceByAccount(account.id);
    if (!device) throw new Error('请先在「设备管理」为账号绑定一台安卓设备');
    if (device.account_id && device.account_id !== account.id) {
      throw new Error('该安卓设备已绑定其他账号，请先解绑');
    }
    if ([...runners.values()].some((r) => r.device?.id === device.id)) {
      throw new Error('该安卓设备已有任务在运行，请先停止');
    }
    if (!settings.dry_run) {
      if (!device.adb_serial) {
        throw new Error('请先在「设备管理」填写 ADB 序列号并完成检测');
      }
      const status = await checkAppium(device.appium_url);
      if (!status.ok) throw new Error(status.error);
    }
  } else if (!settings.dry_run && !account.logged_in) {
    throw new Error('账号未登录，请先在账号矩阵中登录 TikTok');
  }

  const runner = new TaskRunner(task, account, settings, device);
  runners.set(taskId, runner);
  runner.start();
  return taskId;
}

export async function stopTask(taskId) {
  const runner = runners.get(taskId);
  if (runner) await runner.stop();
}

export async function stopAccountTasks(accountId) {
  for (const [id, runner] of runners.entries()) {
    if (runner.account.id === accountId) {
      await runner.stop('账号被删除或停用');
      runners.delete(id);
    }
  }
}

export async function stopAllTasks() {
  for (const runner of runners.values()) {
    await runner.stop('服务关闭');
  }
}
