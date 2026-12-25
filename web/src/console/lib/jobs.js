// The job tray: a long task (an update, a go-live) runs on the server; this follows its log until it ends.
import { api } from './api.js';
import { meta } from '../state/store.js';

let state = { open: false, min: false, running: false, title: '', log: '' };
const listeners = new Set();
const set = (next) => {
  state = { ...state, ...next };
  for (const fn of listeners) fn();
};
export const subscribeTray = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const trayNow = () => state;
export const trayClose = () => set({ open: false });
export const trayToggle = () => set({ min: !state.min });
export const trayMin = (min) => set({ min });

let timer = null;
const pollMs = (name) => meta.polling?.[name] || 15000;

// Follow a job. `onLog(text)` is called with the whole log so far (a screen can show the same log in its own panel).
export function track(jobId, onLog) {
  return new Promise((resolve, reject) => {
    let from = 0;
    set({ open: true, min: false, running: true, title: '', log: '' });
    clearTimeout(timer);
    const tick = async () => {
      try {
        const data = await api('GET', `/api/jobs/${jobId}?from=${from}`);
        const mark = data.status === 'running' ? '' : data.status === 'done' ? '✓ ' : '✗ ';
        const log = data.lines.length
          ? state.log + (state.log ? '\n' : '') + data.lines.join('\n')
          : state.log;
        set({ title: mark + data.title + (data.status === 'running' ? '…' : ''), log });
        if (data.lines.length) onLog?.(log);
        from = data.next;
        if (data.status === 'running') {
          timer = setTimeout(tick, pollMs('jobStatus'));
          return;
        }
        set({ running: false });
        if (data.status === 'done') {
          resolve(data.result);
          setTimeout(() => {
            if (!document.getElementById('tray')?.matches(':hover') && state.title.startsWith('✓'))
              set({ min: true });
          }, 2500);
        } else {
          const full = `${state.log}\n\n${data.error}`;
          set({ log: full });
          onLog?.(full);
          reject(new Error(data.error));
        }
      } catch (error) {
        set({ running: false });
        reject(error);
      }
    };
    tick();
  });
}
export async function doJob(method, path, body, onLog) {
  const { job } = await api(method, path, body);
  return track(job, onLog);
}
