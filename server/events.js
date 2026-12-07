import { EventEmitter } from 'node:events';

export const bus = new EventEmitter();
bus.setMaxListeners(100);

export function broadcast(payload) {
  bus.emit('event', { ...payload, ts: Date.now() });
}

export function log(taskId, message, level = 'info') {
  broadcast({ type: 'log', taskId, level, message });
}
