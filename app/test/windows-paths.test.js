import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRimeDirWin, resolveWeaselHome, RIME_ROOT_WIN, RIME_USER_DIR_WIN, WEASEL_DEFAULT_DIR_WIN } from '../lib/windows-paths.js';

const appData = 'C:\\Users\\test\\AppData\\Roaming';
test('用户目录优先采用注册表，即使目录暂时不可用', () => {
  assert.equal(resolveRimeDirWin({ regQuery: () => 'E:\\My Rime', exists: () => false, appData }), 'E:\\My Rime');
});
test('未配置注册表时优先用户提供的 D 盘目录，其他机器回退 APPDATA', () => {
  const regQuery = () => null;
  assert.equal(resolveRimeDirWin({ regQuery, exists: p => p === RIME_USER_DIR_WIN, appData }), RIME_USER_DIR_WIN);
  assert.equal(resolveRimeDirWin({ regQuery, exists: p => p === appData + '\\Rime', appData }), appData + '\\Rime');
  assert.equal(resolveRimeDirWin({ regQuery, exists: () => false, appData }), RIME_USER_DIR_WIN);
});
test('扫描 D 盘程序目录，按数字版本顺序选存在的可执行文件', () => {
  const existing = new Set([RIME_ROOT_WIN, RIME_ROOT_WIN + '\\weasel-0.9.0\\WeaselServer.exe', RIME_ROOT_WIN + '\\weasel-0.17.4\\WeaselServer.exe']);
  const result = resolveWeaselHome({ regQuery: () => null, exists: p => existing.has(p), readdir: () => ['weasel-0.9.0', 'weasel-0.17.4', 'weasel-1.0.0'], env: {} });
  assert.equal(result, WEASEL_DEFAULT_DIR_WIN);
});
test('注册表可以直接指向已安装版本，也可以指向安装根目录', () => {
  const root = 'E:\\Rime';
  const version = root + '\\weasel-0.20.0';
  const exists = p => [root, version, version + '\\WeaselServer.exe'].includes(p);
  const make = location => resolveWeaselHome({ regQuery: (key, name) => name === 'InstallDir' && key.startsWith('HKCU') ? location : null, exists, readdir: () => ['weasel-0.20.0'], env: {} });
  assert.equal(make(root), version);
  assert.equal(make(version), version);
  assert.equal(resolveWeaselHome({ regQuery: () => null, exists: () => false, readdir: () => [], env: {} }), WEASEL_DEFAULT_DIR_WIN);
});
