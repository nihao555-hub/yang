/**
 * 轻量 Appium / WebDriver 客户端。
 * 直接走 W3C WebDriver HTTP 协议，不引入 webdriverio 等额外依赖。
 * 需要手机已通过 adb 连接，且 Appium 已在指定地址运行。
 */
const ELEMENT_KEY = 'element-6066-11e4-a52e-4f735466cecf';

export class AppiumClient {
  constructor(baseUrl = 'http://127.0.0.1:4723') {
    this.baseUrl = String(baseUrl || 'http://127.0.0.1:4723').replace(/\/+$/, '');
    this.sessionId = null;
  }

  async request(method, pathname, body, timeout = 30000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(this.baseUrl + pathname, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      if (!res.ok) {
        const message = data?.value?.message || data?.message
          || (typeof data === 'string' ? data.slice(0, 200) : '') || `HTTP ${res.status}`;
        throw new Error(message);
      }
      return data && typeof data === 'object' && 'value' in data ? data.value : data;
    } catch (err) {
      if (err.name === 'AbortError') throw new Error(`Appium 请求超时：${pathname}`);
      if (/fetch failed|ECONNREFUSED|ENOTFOUND/i.test(String(err.message))) {
        throw new Error(`无法连接 Appium（${this.baseUrl}），请确认 Appium 服务已启动`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  status() {
    return this.request('GET', '/status', null, 5000);
  }

  async createSession(capabilities) {
    const value = await this.request('POST', '/session', {
      capabilities: { alwaysMatch: capabilities },
    }, 120000);
    const id = value?.sessionId;
    if (!id) throw new Error('Appium 未返回 sessionId，请检查设备连接与驱动');
    this.sessionId = id;
    return value;
  }

  async deleteSession() {
    if (!this.sessionId) return;
    const id = this.sessionId;
    this.sessionId = null;
    await this.request('DELETE', `/session/${id}`, null, 15000).catch(() => {});
  }

  async findElement(strategy) {
    const value = await this.request('POST', `/session/${this.sessionId}/element`, {
      using: strategy.using,
      value: strategy.value,
    }, 8000);
    return value?.[ELEMENT_KEY] || value?.ELEMENT || null;
  }

  async findFirst(strategies = []) {
    for (const strategy of strategies) {
      try {
        const id = await this.findElement(strategy);
        if (id) return id;
      } catch { /* 换下一种选择器 */ }
    }
    return null;
  }

  async click(elementId) {
    await this.request('POST', `/session/${this.sessionId}/element/${elementId}/click`, {}, 10000);
  }

  async sendKeys(elementId, text) {
    const value = String(text);
    await this.request('POST', `/session/${this.sessionId}/element/${elementId}/value`, {
      text: value,
      value: [...value],
    }, 15000);
  }

  async pressKey(keycode) {
    await this.request('POST', `/session/${this.sessionId}/appium/device/press_keycode`, { keycode }, 8000);
  }

  async activateApp(appId) {
    await this.request('POST', `/session/${this.sessionId}/appium/device/activate_app`, { appId }, 20000);
  }

  async getWindowRect() {
    const r = await this.request('GET', `/session/${this.sessionId}/window/rect`, null, 8000);
    return { width: Number(r?.width) || 1080, height: Number(r?.height) || 1920, x: r?.x || 0, y: r?.y || 0 };
  }

  async swipe(x1, y1, x2, y2, duration = 300) {
    await this.request('POST', `/session/${this.sessionId}/actions`, {
      actions: [{
        type: 'pointer',
        id: 'finger1',
        parameters: { pointerType: 'touch' },
        actions: [
          { type: 'pointerMove', duration: 0, x: Math.round(x1), y: Math.round(y1) },
          { type: 'pointerDown', button: 0 },
          { type: 'pause', duration: 80 },
          { type: 'pointerMove', duration: Math.max(80, Number(duration) || 300), x: Math.round(x2), y: Math.round(y2) },
          { type: 'pointerUp', button: 0 },
        ],
      }],
    }, 12000);
  }

  async getSource() {
    return this.request('GET', `/session/${this.sessionId}/source`, null, 15000);
  }
}

export async function checkAppium(url, timeout = 4000) {
  try {
    const client = new AppiumClient(url);
    const value = await client.request('GET', '/status', null, timeout);
    return { ok: true, info: value || {} };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
