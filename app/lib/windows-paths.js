// Windows 路径选择纯逻辑：注入文件系统与注册表，便于在非 Windows 上测试。
import path from 'node:path';

export const RIME_ROOT_WIN = 'D:\\Program Files (x86)\\Rime';
export const WEASEL_DEFAULT_DIR_WIN = path.win32.join(RIME_ROOT_WIN, 'weasel-0.17.4');
export const RIME_USER_DIR_WIN = path.win32.join(RIME_ROOT_WIN, 'UserData');

export function resolveRimeDirWin({ regQuery, exists, appData }) {
  // 即使目标暂不存在，也不能忽略注册表而悄悄操作另一个用户目录。
  const configured = regQuery('HKCU\\Software\\Rime\\Weasel', 'RimeUserDir');
  if (configured) return configured;
  if (exists(RIME_USER_DIR_WIN)) return RIME_USER_DIR_WIN;
  const fallback = path.win32.join(appData, 'Rime');
  return exists(fallback) ? fallback : RIME_USER_DIR_WIN;
}

export function resolveWeaselHome({ regQuery, exists, readdir, env }) {
  const roots = [
    ...['HKCU\\Software\\Rime\\Weasel', 'HKLM\\SOFTWARE\\Rime\\Weasel', 'HKLM\\SOFTWARE\\WOW6432Node\\Rime\\Weasel']
      .flatMap((key) => [regQuery(key, 'InstallDir'), regQuery(key, 'WeaselRoot')]),
    RIME_ROOT_WIN,
    WEASEL_DEFAULT_DIR_WIN,
    'D:\\Program Files\\Rime',
    env.ProgramFiles && path.win32.join(env.ProgramFiles, 'Rime'),
    env['ProgramFiles(x86)'] && path.win32.join(env['ProgramFiles(x86)'], 'Rime'),
    'C:\\Program Files\\Rime',
    'C:\\Program Files (x86)\\Rime',
  ].filter(Boolean);
  const seen = new Set();
  for (const rawRoot of roots) {
    const root = path.win32.normalize(rawRoot);
    const key = root.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (!exists(root)) continue;
    if (exists(path.win32.join(root, 'WeaselServer.exe'))) return root;
    let names = [];
    try { names = readdir(root); } catch { /* 没有读取权限 */ }
    const dirs = names.filter((n) => /^weasel-\d/i.test(n))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map((n) => path.win32.join(root, n))
      .filter((d) => exists(path.win32.join(d, 'WeaselServer.exe')));
    if (dirs.length) return dirs[0];
  }
  return WEASEL_DEFAULT_DIR_WIN;
}
