import { useCallback, useEffect, useState } from 'react';

export async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text }; }
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

export function useApi(path, deps = []) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const result = await api(path);
      setData(result);
      setError('');
      return result;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setLoading(false);
    }
  }, [path, ...deps]);

  useEffect(() => { reload(); }, [reload]);

  return { data, loading, error, reload, setData };
}

/* ------------------------------- WebSocket ------------------------------- */
let socket = null;
const subscribers = new Set();
let retry = null;

export function initWS() {
  if (socket || typeof window === 'undefined') return;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  socket = new WebSocket(`${proto}://${location.host}/ws`);

  socket.onmessage = (evt) => {
    let msg;
    try { msg = JSON.parse(evt.data); } catch { return; }
    for (const fn of subscribers) fn(msg);
  };
  socket.onclose = () => {
    socket = null;
    clearTimeout(retry);
    retry = setTimeout(initWS, 2000);
  };
}

export function onWs(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}
