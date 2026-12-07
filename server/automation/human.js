export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function randInt(min, max) {
  const a = Math.min(min, max);
  const b = Math.max(min, max);
  return Math.floor(Math.random() * (b - a + 1)) + a;
}

export function chance(percent) {
  return Math.random() * 100 < Number(percent || 0);
}

export function pick(arr) {
  if (!Array.isArray(arr) || !arr.length) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

export async function humanType(locator, text, speed = 60) {
  for (const ch of String(text)) {
    await locator.pressSequentially(ch, { delay: randInt(speed * 0.4, speed * 1.2) });
  }
}

export function short(text, n = 60) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n)}…` : s;
}
