export const SELECTORS = {
  like: [
    '[data-e2e="like-icon"]',
    '[data-e2e="browse-like-icon"]',
    '[data-e2e="like-button"]',
    'button[aria-label*="like" i]',
    'button[aria-label*="赞"]',
  ],
  comment: [
    '[data-e2e="comment-icon"]',
    '[data-e2e="browse-comment-icon"]',
    '[data-e2e="comment-button"]',
    'button[aria-label*="comment" i]',
    'button[aria-label*="评论"]',
  ],
  commentInput: [
    '[data-e2e="comment-input"] .public-DraftEditor-content',
    '[data-e2e="comment-input"] div[contenteditable="true"]',
    'div[contenteditable="true"][role="textbox"]',
    '.public-DraftEditor-content[contenteditable="true"]',
    'div[contenteditable="true"]',
  ],
  commentSubmit: [
    '[data-e2e="comment-post"]',
    'button[data-e2e="comment-post"]',
    '[data-e2e="comment-input"] button[type="submit"]',
  ],
  videoDesc: [
    '[data-e2e="browse-video-desc"]',
    '[data-e2e="search-card-desc"]',
    '[data-e2e="video-desc"]',
  ],
  loginWall: [
    '[data-e2e="login-modal"]',
    '[data-e2e="login-modal-container"]',
    '#login-container',
  ],
};

export function parseProxy(raw) {
  if (!raw) return undefined;
  try {
    const url = new URL(raw.includes('://') ? raw : `http://${raw}`);
    const proxy = { server: `${url.protocol}//${url.hostname}${url.port ? `:${url.port}` : ''}` };
    if (url.username) proxy.username = decodeURIComponent(url.username);
    if (url.password) proxy.password = decodeURIComponent(url.password);
    return proxy;
  } catch {
    return undefined;
  }
}

export const COOKIE_NAMES = ['sessionid', 'sessionid_ss', 'sid_guard'];
