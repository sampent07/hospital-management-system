import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const windows = process.platform === 'win32';
const python = join(root, '.venv', windows ? 'Scripts/python.exe' : 'bin/python');
const frontend = join(root, 'frontend/web-staff');
const vite = join(frontend, 'node_modules/vite/bin/vite.js');
const children = [];
let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue;
    // Chỉ dừng cây tiến trình do lệnh dev này tạo, không chạm server có sẵn.
    if (windows) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else child.kill('SIGTERM');
  }
  process.exitCode = code;
}

function launch(command, args, cwd) {
  const child = spawn(command, args, { cwd, stdio: 'inherit', windowsHide: true });
  children.push(child);
  child.on('error', error => { console.error(error.message); stop(1); });
  child.on('exit', code => { if (!stopping) stop(code ?? 1); });
  return child;
}

async function portAvailable(port) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', error => error.code === 'EADDRINUSE' ? resolve(false) : reject(error));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

async function ready(url, check) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return response.ok && await check(response);
  } catch { return false; }
}

async function main() {
  if (!existsSync(python) || !existsSync(vite)) {
    throw new Error('Thiếu môi trường đã cài. Xem hướng dẫn thiết lập lần đầu trong docs/ADMIN.md.');
  }
  const apiUrl = 'http://127.0.0.1:8000';
  const webUrl = 'http://127.0.0.1:5173';
  const backendFree = await portAvailable(8000);
  const webFree = await portAvailable(5173);
  if (!backendFree && !await ready(`${apiUrl}/api/v1/openapi.json`, async response => Boolean((await response.json()).paths?.['/api/v1/admin/dashboard-stats']))) {
    throw new Error('Cổng 8000 đang được ứng dụng khác dùng. Hãy giải phóng cổng trước khi chạy lại.');
  }
  if (!webFree && !await ready(webUrl, async response => (await response.text()).includes('/src/main.tsx'))) {
    throw new Error('Cổng 5173 đang được ứng dụng khác dùng. Hãy giải phóng cổng trước khi chạy lại.');
  }
  if (backendFree) {
    launch(python, ['-m', 'uvicorn', 'app.main:app', '--reload', '--host', '127.0.0.1', '--port', '8000'], join(root, 'backend'));
    const deadline = Date.now() + 30000;
    while (!stopping && !await ready(apiUrl, async () => true)) {
      if (Date.now() > deadline) throw new Error('Backend chưa khởi động thành công. Kiểm tra lỗi ở terminal.');
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  } else console.log('Backend Smart OPD đang chạy, tiếp tục dùng server hiện có.');
  if (stopping) return;
  if (webFree) launch(process.execPath, [vite, '--host', '127.0.0.1', '--port', '5173', '--strictPort', ...process.argv.slice(2)], frontend);
  else console.log('Giao diện đang chạy, tiếp tục dùng server hiện có.');
  console.log(`\nSmart OPD: ${webUrl}\nĐăng nhập bằng tài khoản hiện có. Nhấn Ctrl+C để dừng các server được mở bởi lệnh này.\n`);
}

process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
main().catch(error => { console.error(error.message); stop(1); });
