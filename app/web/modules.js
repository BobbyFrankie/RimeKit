// RimeKit · 模块清单（**前后端唯一事实源**）
//
// ★ Windows 移植版：上游的 sysinit（rimeKit 系统初始化）、unseal（Gatekeeper 解隔离）、
//   libretv（rimeKit 上的常驻 Node 服务）都强依赖 rimeKit，在 Windows 上没有对等物，
//   因此不再挂进清单 —— 前端侧边栏与后端路由都由这份清单派生，删条目即彻底下线。
export const MODULES = Object.freeze([
  {
    id: 'rime',
    title: 'Rime 输入法',
    icon: 'ime',
    view: './views/rime.js',
    backend: 'rime.js',
  },
  {
    id: 'backup',          // 后端注册表键与 runTask('backup', …) 用这个
    viewId: 'backups',     // 前端路由 #/backups
    title: '备份中心',
    icon: 'backups',
    view: './views/backups.js',
    backend: 'backup.js',
  },
  {
    // 没有独立页面、也不占侧边栏：入口是**顶栏**的版本号胶囊（见 app.js 的 initUpdateChip）。
    id: 'selfupdate',
    title: 'RimeKit 自更新',
    icon: null,
    view: null,
    backend: 'selfupdate.js',
    nav: false,
  },
]);

/** 侧边栏顺序 = 清单顺序（过滤掉 nav:false 的）。 */
export const NAV_MODULES = MODULES.filter((m) => m.nav !== false);

/** 后端模块 id → 文件名。 */
export const BACKEND_MODULES = MODULES.filter((m) => m.backend);
