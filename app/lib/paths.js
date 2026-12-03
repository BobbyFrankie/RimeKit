// 路径与可执行文件的唯一来源。其他文件不得自行拼接这些路径。
// 本文件只用 node:fs/path/os/url + 只读的注册表查询；唯一的子进程出口是 lib/exec.js。
//
// ★ Windows 移植版：rimeKit 分支保留（darwin 下行为与上游一致），
//   win32 分支把 Squirrel/鼠须管 换成 Weasel/小狼毫，把 ~/Library/Rime 换成注册表里的用户目录。

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const IS_WIN = process.platform === 'win32';
export const IS_MAC = process.platform === 'darwin';

export const APP_DIR = path.resolve(__dirname, '..');
export const WEB_DIR = path.join(APP_DIR, 'web');

export const HOME = os.homedir();
/** 数据根目录；启动器与 server.js 都要写同一个 server.out，因此必须共用 */
export const MACKIT_DIR = path.join(HOME, '.mackit');
export const RUNTIME_JSON = path.join(MACKIT_DIR, 'runtime.json');
export const LOGS_DIR = path.join(MACKIT_DIR, 'logs');
export const HISTORY_DIR = path.join(MACKIT_DIR, 'history');
export const WEBDAV_JSON = path.join(MACKIT_DIR, 'webdav.json');
/** 已安装的万象发行版 id（Pro 各包主方案同为 wanxiang_pro，靠它区分辅助码版本） */
export const WANXIANG_EDITION = path.join(MACKIT_DIR, 'wanxiang-edition');
export const CACHE_DIR = path.join(MACKIT_DIR, 'cache');

const regQuery = (key, name) => {
  if (!IS_WIN) return null;
  try {
    const out = execFileSync('reg', ['query', key, '/v', name], {
      encoding: 'utf8', windowsHide: true, timeout: 8000,
    });
    const m = /REG_(?:SZ|EXPAND_SZ)\s+([^\r\n]+)/.exec(out);
    return m ? m[1].trim() : null;
  } catch {
    return null;
  }
};

/** Windows：小狼毫的用户数据目录（Weasel 设置里可改，所以必须问注册表）。 */
function resolveRimeDirWin() {
  const fromReg = regQuery('HKCU\\Software\\Rime\\Weasel', 'RimeUserDir');
  const fallback = path.join(process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming'), 'Rime');
  for (const c of [fromReg, fallback]) {
    if (c && fs.existsSync(c)) return c;
  }
  return fromReg || fallback;
}

/** Windows：小狼毫安装目录（官方装在 ...\Rime\weasel-<ver>\，版本号会变，只能扫）。 */
function resolveWeaselHome() {
  const roots = [
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Rime'),
    'C:\\Program Files\\Rime',
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Rime'),
  ].filter(Boolean);
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    let names = [];
    try { names = fs.readdirSync(root); } catch { names = []; }
    const dirs = names
      .filter((n) => /^weasel-\d/i.test(n))
      .map((n) => path.join(root, n))
      .filter((d) => fs.existsSync(path.join(d, 'WeaselServer.exe')))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
    if (dirs.length > 0) return dirs[0];
    if (fs.existsSync(path.join(root, 'WeaselServer.exe'))) return root;
  }
  const fromReg = regQuery('HKLM\\SOFTWARE\\WOW6432Node\\Rime\\Weasel', 'InstallDir');
  return fromReg || 'C:\\Program Files\\Rime';
}

// Rime 用户目录
export const RIME_DIR = IS_WIN ? resolveRimeDirWin() : path.join(HOME, 'Library', 'Rime');
/** 前端外观配置（整份由本应用 patch 的那两个文件） */
export const RIME_CUSTOM = path.join(RIME_DIR, IS_WIN ? 'weasel.custom.yaml' : 'squirrel.custom.yaml');
export const RIME_SQUIRREL = path.join(RIME_DIR, IS_WIN ? 'weasel.yaml' : 'squirrel.yaml');
export const RIME_BUILD_SQUIRREL = path.join(RIME_DIR, 'build', IS_WIN ? 'weasel.yaml' : 'squirrel.yaml');
export const RIME_BUILD_DEFAULT = path.join(RIME_DIR, 'build', 'default.yaml');
export const RIME_DEFAULT_CUSTOM = path.join(RIME_DIR, 'default.custom.yaml');
/** F4 / Ctrl+~ 切换后由 librime 写入 var.previously_selected_schema */
export const RIME_USER_YAML = path.join(RIME_DIR, 'user.yaml');

// —— 输入法前端本体 ——
export const WEASEL_HOME = IS_WIN ? resolveWeaselHome() : null;
/** Windows：Weasel 服务进程（判定「小狼毫在不在」的唯一依据） */
export const WEASEL_SERVER = IS_WIN ? path.join(WEASEL_HOME, 'WeaselServer.exe') : null;
/** Windows：部署程序，等价于 Squirrel --reload */
export const WEASEL_DEPLOYER = IS_WIN ? path.join(WEASEL_HOME, 'WeaselDeployer.exe') : null;
/** Windows：安装/卸载向导（切换用户目录用，只在提示里出现） */
export const WEASEL_SETUP = IS_WIN ? path.join(WEASEL_HOME, 'WeaselSetup.exe') : null;
/** Windows：Weasel 自带的 7z（解压发行包用它，系统不保证有 unzip） */
export const SEVENZIP_BIN = IS_WIN ? path.join(WEASEL_HOME, '7z.exe') : null;

export const SQUIRREL_APP = '/Library/Input Methods/Squirrel.app';
export const SQUIRREL_PLIST = path.join(SQUIRREL_APP, 'Contents', 'Info.plist');
/** 兼容旧名：win32 下指向 WeaselServer.exe，darwin 下指向 Squirrel 可执行 */
export const SQUIRREL_BIN = IS_WIN ? WEASEL_SERVER : path.join(SQUIRREL_APP, 'Contents', 'rimeKit', 'Squirrel');
/** librime 插件目录（官方 pkg 里在 Contents/Frameworks/rime-plugins） */
export const SQUIRREL_PLUGINS = path.join(SQUIRREL_APP, 'Contents', 'Frameworks', 'rime-plugins');
/** librime-lua 插件：万象的处理器/翻译器全是 lua，缺它整包跑不起来 */
export const SQUIRREL_LUA = path.join(SQUIRREL_PLUGINS, 'librime-lua.dylib');
/** 打包版参数与 librime 上游不同（-e <dict> <out>），且以 cwd 作用户目录 */
export const RIME_DICT_MANAGER = IS_WIN
  ? path.join(WEASEL_HOME, 'rime_dict_manager.exe')
  : path.join(SQUIRREL_APP, 'Contents', 'rimeKit', 'rime_dict_manager');

// 自身（自更新）
export const REPO_DIR = path.resolve(APP_DIR, '..');
export const GIT_DIR = path.join(REPO_DIR, '.git');

// LibreTV
export const LIBRETV_DIR = path.join(MACKIT_DIR, 'libretv');
export const LIBRETV_STATE_JSON = path.join(LIBRETV_DIR, 'state.json');
export const LIBRETV_LOG = path.join(LIBRETV_DIR, 'libretv.log');
/** 避开 8080（LibreTV 默认）与 18080（MacKit） */
export const LIBRETV_DEFAULT_PORT = 19080;

export function exists(p) {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

export function readTextSafe(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return null; }
}

/** 不能 import exec.js（会成环），因此这里自带一个同形态的 coded error */
export function mkCodedError(code, message, detail) {
  const err = new Error(message);
  err.code = code;
  if (detail) err.detail = detail;
  return err;
}

/** 裸 fs 错误没有 code，会被上层报成 502，所以统一转成 IO_ERROR */
export function writeText(p, text) {
  try { fs.writeFileSync(p, text, 'utf8'); }
  catch (err) { throw mkCodedError('IO_ERROR', `写入失败：${p}`, String(err && err.message)); }
}

export function tailLines(text, n = 3) {
  return String(text || '').trim().split('\n').slice(-n).join('\n');
}

/** 按行拆分并去掉空行与首尾空白（全项目唯一实现） */
export function lines(text) {
  return String(text || '').split(/\r?\n/).map((s) => s.trim()).filter((s) => s.length > 0);
}

function firstExisting(candidates, fallback) {
  for (const c of candidates) {
    if (c && exists(c)) return c;
  }
  return fallback;
}

/** PATH 里的目录（Windows 用 ';' 分隔） */
function pathDirs() {
  return String(process.env.PATH || process.env.Path || '')
    .split(IS_WIN ? ';' : ':')
    .filter((d) => d.length > 0);
}

function firstOnPath(name) {
  const names = IS_WIN && !/\.(exe|cmd|bat)$/i.test(name) ? [`${name}.exe`, name] : [name];
  for (const dir of pathDirs()) {
    for (const n of names) {
      const p = path.join(dir, n);
      if (exists(p)) return p;
    }
  }
  return null;
}

const BREW_PREFIX = process.arch === 'arm64' ? '/opt/homebrew' : '/usr/local';
const SYSTEM_ROOT = process.env.SystemRoot || 'C:\\Windows';
const SYSTEM32 = path.join(SYSTEM_ROOT, 'System32');

// —— 外部工具（固定绝对路径；不接受 HTTP 入参直通）——
// Windows 下 git 允许缺省：只有「自更新 / 查雾凇上游 HEAD」会用到，缺了就在界面上报错。
export const GIT_BIN = IS_WIN
  ? (firstExisting([
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Git', 'cmd', 'git.exe'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Git', 'bin', 'git.exe'),
    firstOnPath('git'),
  ].filter(Boolean), 'git.exe'))
  : firstExisting(['/usr/bin/git'], '/usr/bin/git');
export const XATTR_BIN = firstExisting(['/usr/bin/xattr'], '/usr/bin/xattr');
export const SECURITY_BIN = firstExisting(['/usr/bin/security'], '/usr/bin/security');
export const OSASCRIPT_BIN = firstExisting(['/usr/bin/osascript'], '/usr/bin/osascript');
/** 只用于「打开目录」：win32 = explorer.exe，参数数组调用，不拼 shell */
export const OPEN_BIN = IS_WIN
  ? path.join(SYSTEM32, 'explorer.exe')
  : firstExisting(['/usr/bin/open'], '/usr/bin/open');
/** win32：优先 Weasel 自带的 curl.exe（一定有），其次系统 curl.exe */
export const CURL_BIN = IS_WIN
  ? firstExisting([
    WEASEL_HOME && path.join(WEASEL_HOME, 'curl.exe'),
    path.join(SYSTEM32, 'curl.exe'),
    firstOnPath('curl'),
  ].filter(Boolean), path.join(SYSTEM32, 'curl.exe'))
  : firstExisting(['/usr/bin/curl'], '/usr/bin/curl');
export const SPCTL_BIN = firstExisting(['/usr/sbin/spctl'], '/usr/sbin/spctl');
export const SIPS_BIN = firstExisting(['/usr/bin/sips'], '/usr/bin/sips');
/** pid 会被系统复用，发信号前必须核对命令行 */
export const PS_BIN = firstExisting(['/bin/ps', '/usr/bin/ps'], '/bin/ps');
/** Next.js standalone 启动后进程标题被改写，只能靠 cwd 认出是自己那份 */
export const LSOF_BIN = firstExisting(['/usr/sbin/lsof', '/usr/bin/lsof'], '/usr/sbin/lsof');
export const BASH_BIN = firstExisting(['/bin/bash', '/usr/local/bin/bash'], '/bin/bash');
export const NODE_BIN = IS_WIN
  ? process.execPath
  : firstExisting(
    ['/opt/homebrew/bin/node', '/usr/local/bin/node', ...pathDirs().map((d) => path.join(d, 'node'))],
    process.execPath
  );
export const NPM_BIN = IS_WIN
  ? firstExisting([path.join(path.dirname(process.execPath), 'npm.cmd')], 'npm.cmd')
  : firstExisting(
    [`${BREW_PREFIX}/bin/npm`, '/opt/homebrew/bin/npm', '/usr/local/bin/npm'],
    firstOnPath('npm') || `${BREW_PREFIX}/bin/npm`
  );
export const PNPM_BIN = IS_WIN
  ? firstExisting([path.join(path.dirname(process.execPath), 'pnpm.cmd')], 'pnpm.cmd')
  : firstExisting(
    [`${BREW_PREFIX}/bin/pnpm`, '/opt/homebrew/bin/pnpm', '/usr/local/bin/pnpm',
      path.join(HOME, 'Library', 'pnpm', 'pnpm'), path.join(HOME, '.local', 'share', 'pnpm', 'pnpm')],
    firstOnPath('pnpm') || `${BREW_PREFIX}/bin/pnpm`
  );
/** Windows 10 1803+ 自带 tar.exe（解 .tar.gz 用）；注意它不能解 zip */
export const TAR_BIN = IS_WIN ? path.join(SYSTEM32, 'tar.exe') : firstExisting(['/usr/bin/tar'], '/usr/bin/tar');
/** 解 zip：win32 = Weasel 自带 7z.exe（调用方式见 lib/rime.js 的 unzipZip），darwin = 系统 unzip */
export const UNZIP_BIN = IS_WIN ? SEVENZIP_BIN : firstExisting(['/usr/bin/unzip'], '/usr/bin/unzip');
/** win32：读文件版本号等系统查询都走它（只读命令，参数由模块侧固定构造） */
export const POWERSHELL_BIN = IS_WIN ? path.join(SYSTEM32, 'WindowsPowerShell', 'v1.0', 'powershell.exe') : null;
/** win32：按 pid 整棵进程树回收（POSIX 的 kill(-pid) 在 Windows 上不存在） */
export const TASKKILL_BIN = IS_WIN ? path.join(SYSTEM32, 'taskkill.exe') : null;
/** win32：只读查字体注册表（枚举已安装字体族名，参数由 lib/rime.js 固定构造） */
export const REG_BIN = IS_WIN ? path.join(SYSTEM32, 'reg.exe') : null;

const PATH_PREFIX = IS_WIN
  ? [
    path.dirname(process.execPath),
    SYSTEM32,
    path.join(SYSTEM32, 'WindowsPowerShell', 'v1.0'),
    SYSTEM_ROOT,
    WEASEL_HOME,
    GIT_BIN.includes(path.sep) ? path.dirname(GIT_BIN) : null,
  ].filter(Boolean)
  : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'];

/** 注入子进程的 PATH：固定前缀 + 各工具自身目录（宿主 PATH 不继承，否则 nvm/fnm 装的 node 找不到） */
export const EXEC_PATH = (() => {
  const dirs = [NODE_BIN, GIT_BIN.includes(path.sep) ? GIT_BIN : null]
    .filter(Boolean)
    .map((bin) => path.dirname(bin));
  const seen = new Set();
  const out = [];
  for (const d of [...PATH_PREFIX, ...dirs]) {
    if (!seen.has(d)) { seen.add(d); out.push(d); }
  }
  return out;
})();
/** Windows 的 PATH 分隔符是 ';'（这是 exec.js 唯一该用的拼法） */
export const EXEC_PATH_STR = EXEC_PATH.join(IS_WIN ? ';' : ':');

let dirModeFixed = false;

/** 幂等创建数据目录；权限只在进程内收紧一次（ensureDirs 每写一行日志都会被调用） */
export function ensureDirs() {
  for (const dir of [MACKIT_DIR, LOGS_DIR, HISTORY_DIR, CACHE_DIR]) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  if (dirModeFixed) return;
  dirModeFixed = true;
  // POSIX 权限位在 Windows 上无意义（chmod 只改只读位），直接跳过
  if (IS_WIN) return;
  for (const dir of [MACKIT_DIR, LOGS_DIR, HISTORY_DIR, CACHE_DIR]) {
    try { fs.chmodSync(dir, 0o700); } catch { /* 目录可能不属于当前用户，chmod 失败不致命 */ }
  }
}

export const DEFAULT_PORT = 18080;
export const LOOPBACK = '127.0.0.1';
