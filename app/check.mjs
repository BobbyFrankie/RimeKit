// 跨平台 JavaScript 语法检查，不依赖 Unix shell 或 find。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let failed = false;
function check(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const name = path.join(dir, entry.name);
    if (entry.isDirectory()) check(name);
    else if (/\.(?:js|mjs)$/.test(entry.name)) {
      const result = spawnSync(process.execPath, ['--check', name], { stdio: 'inherit' });
      if (result.status !== 0) failed = true;
    }
  }
}
check(fileURLToPath(new URL('.', import.meta.url)));
if (failed) process.exitCode = 1;
else console.log('语法检查通过');
