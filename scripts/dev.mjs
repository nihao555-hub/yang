import { spawn } from 'node:child_process';

const procs = [];

function run(name, cmd, args, color) {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  const prefix = `\x1b[${color}m[${name}]\x1b[0m`;
  p.stdout.on('data', (d) => process.stdout.write(`${prefix} ${d}`));
  p.stderr.on('data', (d) => process.stderr.write(`${prefix} ${d}`));
  p.on('exit', (code) => {
    if (code !== 0 && code !== null) console.log(`${prefix} 进程退出，代码 ${code}`);
  });
  procs.push(p);
  return p;
}

run('server', process.execPath, ['server/index.js'], '36');
run('web', 'npx', ['vite'], '35');

const stop = () => {
  for (const p of procs) {
    try { p.kill('SIGTERM'); } catch { /* ignore */ }
  }
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

console.log('\n  开发模式启动中… 控制台: http://localhost:5173\n');
