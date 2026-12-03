// RimeKit · Rime 输入法（视图）

/** 平台差异：Windows = 小狼毫 Weasel，rimeKit = 鼠须管 Squirrel（后端 status.weaselHome 非空即 Windows） */
const isWin = (s) => !!(s && s.weaselHome);
const frontName = (s) => (isWin(s) ? '小狼毫' : '鼠须管');
const cfgName = (s) => (isWin(s) ? 'weasel.yaml' : 'squirrel.yaml');
const customName = (s) => (isWin(s) ? 'weasel.custom.yaml' : 'squirrel.custom.yaml');
const rimeDirLabel = (s) => (s && s.dir) || (isWin(s) ? 'D:\\Program Files (x86)\\Rime\\UserData' : '~/Library/Rime');
const sourceLabel = (s, src) => {
  const map = isWin(s)
    ? { squirrel: 'weasel.yaml', build: 'build/weasel.yaml', degraded: '降级（仅名称）' }
    : { squirrel: 'squirrel.yaml', build: 'build/squirrel.yaml', degraded: '降级（仅名称）' };
  return map[src] || src;
};
/** 输入法前端缺失的完整指引：只在顶部状态卡说一次，操作卡片只指回上方便可，别同页念两遍 */
const setupHint = (s) => (isWin(s)
  ? '未安装小狼毫（Weasel）：万象拼音需要它来加载。从 rime.im/download 下载安装后，'
    + '在任务栏输入法图标里切到「中州韵 / 小狼毫」确认能打字，再回来安装万象。'
  : '未安装鼠须管（Squirrel）：万象拼音需要它来加载。brew install --cask squirrel-app，'
    + '或从 rime.im/download 下载。首次安装后必须注销或重启一次，才会出现在输入法列表里；'
    + '之后到「系统设置 → 键盘 → 输入法」添加「鼠须管」。');

/** 缩略图共用底：棋盘格表示「候选窗浮在桌面之上」，半透明皮肤（alpha<1）能看出叠色 */
const PREVIEW_BG = 'border-radius:6px; padding:5px; background:repeating-conic-gradient(#ececec 0% 25%, #fafafa 0% 50%) 0 0 / 10px 10px';
/** 卡片「本次挑选」的描边（与「当前生效」的徽章不是一回事） */
const CARD_SELECTED = ' border-color:var(--accent); box-shadow:0 0 0 2px color-mix(in srgb, var(--accent) 35%, transparent);';

// 上游结论的 5 分钟缓存（跨 mount 复用）。
let grammarUpstreamCache = { at: 0, value: null };
let wanxiangCache = { at: 0, value: null };
let riceCache = { at: 0, value: null };
let dictCache = { at: 0, value: null };
const UPSTREAM_TTL_MS = 5 * 60_000;
const cacheFresh = (c) => !!(c.value && Date.now() - c.at < UPSTREAM_TTL_MS);

/** 日期 → `2026/11/25`（词库与模型两处结论行共用，原先各写了一份）。 */
const fmtDay = (ms) => (ms
  ? new Date(ms).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
  : '未知');
/** 日期+时分 → `2026/12/01 16:36`（词库同步时间用；词库版本号是上游打的日期，不等于同步时间） */
const fmtWhen = (iso) => {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '未知';
  const d = new Date(t);
  const p2 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};

export default {
  id: 'rime',
  title: 'Rime 输入法',

  mount(root, ctx) {
    const { el, ui, api } = ctx;
    const S = {
      status: null, skins: null, appearance: null, skin: null, layoutIdx: null,
      // 上游结论：有 5 分钟内缓存就直接用，省掉切页时的一次联网
      grammarUpstream: cacheFresh(grammarUpstreamCache) ? grammarUpstreamCache.value : null,
      checkingGrammar: false,
      wanxiang: cacheFresh(wanxiangCache) ? wanxiangCache.value : null,
      checkingWanxiang: false,
      wanxiangEdition: 'base',
      rice: cacheFresh(riceCache) ? riceCache.value : null,
      checkingRice: false,
      dict: cacheFresh(dictCache) ? dictCache.value : null,
      checkingDict: false,
      riceScheme: 'rime_ice',
      grammar: null,
    };
    /** 上游是否明确「有新版」：只有这种情况才允许点更新（与 LibreTV 一致）。 */
    const hasNew = (u) => !!(u && !u.remoteError && u.upToDate === false);
    const head = el('div', { class: 'view-head' });
    const body = el('div');
    root.append(head, body);

    // 数据
    /** 重入保护：任务 done 事件可能连发，重复 load 会重复请求并反复重建整页 DOM */
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      body.innerHTML = '';
      body.append(el('div', { class: 'view-loading', text: '正在读取 Rime 状态…' }));
      try {
        const [status, skins, appearance, grammar] = await Promise.all([
          api('GET', '/api/rime/status'), api('GET', '/api/rime/skins'),
          api('GET', '/api/rime/appearance'), api('GET', '/api/rime/grammar'),
        ]);
        S.status = status; S.skins = skins; S.appearance = appearance; S.grammar = grammar;
        // appliedXxx = 配置里**正在生效**的值（决定「当前使用」徽章）；
        if (status.currentSkin) S.appliedSkin = status.currentSkin;
        if (status.currentLayout) {
          S.appliedLayoutIdx = layoutIndexOf(appearance.layouts, status.currentLayout, status.currentOrientation);
        }
        // 预选：只在首次进入时对齐到生效值，之后保留用户的选择
        if (S.skin == null) S.skin = S.appliedSkin || '';
        if (S.layoutIdx == null) S.layoutIdx = S.appliedLayoutIdx || 1;
        render();
        // 进页面就把「整包 / 模型有没有新版」查出来（用户诉求：「有新版本我都不知道」）。
        // 不 await、不阻塞渲染；5 分钟内有结论就不重复发请求。
        if (!S.grammarUpstream && !S.checkingGrammar) checkGrammarUpstream(false);
        if (!S.wanxiang && !S.checkingWanxiang) checkWanxiang(false);
        if (!S.rice && !S.checkingRice && (!S.status || S.status.hasGit !== false)) checkRice(false);
        if (!S.dict && !S.checkingDict) checkDict(false);
      } catch (err) {
        body.innerHTML = '';
        body.append(el('div', { class: 'err-box', text: `读取失败：${err.message || err}` }));
      } finally {
        loading = false;
      }
    }
    const gated = () => !!(S.status && S.status.mainSchemaExists === false);     // 主方案缺失 → 置灰

    // 渲染
    function render() {
      head.innerHTML = '';
      head.append(
        el('div', {}, [el('h1', { text: 'Rime 输入法' }), el('div', { class: 'muted', text: '万象 / 雾凇 · 语法模型 · 外观' })]),
        el('div', { class: 'row' }, [
          // 联网无通道可选：出网由系统层 TUN 分流。
          el('button', { class: 'btn', type: 'button', text: '⟳ 重新检测', on: { click: load } }),
        ]),
      );
      body.innerHTML = '';
      body.append(statusCard(), distsCard(), grammarCard(), dictCard(), skinGrid(), appearanceCard(), customCard());
    }

    function statusCard() {
      const s = S.status || {};
      const lights = [
        ['Rime 目录', !!s.dirExists, rimeDirLabel(s)],
        ['主方案', !!s.mainSchemaExists,
          s.wanxiangSchema ? `${s.wanxiangSchema}（万象）` : (s.riceSchema ? `${s.riceSchema}（雾凇）` : '未安装')],
        [frontName(s), !!(s.squirrelDeployable && s.squirrelLua !== false),
          !s.squirrelDeployable ? '未安装' : (s.squirrelVersion ? `v${s.squirrelVersion}` : '版本未知') + (s.squirrelLua === false ? ' · 不带 lua' : '')],
      ];
      // 三件套（目录 / 主方案 / Squirrel）：一格里「灯 + 名称 + 路径」，
      // 不再用 row--between 把名称和路径拉到卡片两端
      const lightCells = lights.map(([k, ok, extra]) => el('div', {}, [
        el('div', { class: 'stat__k', style: 'display:flex; align-items:center; gap:6px' }, [ui.statusLight(ok ? 'ok' : 'warn'), k]),
        el('div', { class: 'stat__v mono', style: 'font-size:12px; font-weight:400; color:var(--fg-muted)', text: extra }),
      ]));
      const src = s.skinSource ? ui.badge('皮肤来源 ' + sourceLabel(s, s.skinSource), 'muted') : null;
      const allOk = s.dirExists && s.mainSchemaExists;
      const curSchema = (S.appearance && S.appearance.currentSchema) || null;
      return ui.card('状态', el('div', {}, [
        el('div', { class: 'stat-grid', style: '--stat-min:200px' }, lightCells),
        el('div', { class: 'stat-grid', style: '--stat-min:160px; margin-top:var(--space-3)' }, [
          ui.stat('当前方案', curSchema || '—'),
          ui.stat('当前皮肤', s.currentSkin || '—'),
          ui.stat('当前布局', s.currentLayout ? `${s.currentLayout} / ${s.currentOrientation || '—'}` : '—'),
        ]),
        el('div', { class: 'muted', style: 'margin-top:var(--space-3)', text: '输入法里按 F4 或 Ctrl+~ 切换方案。' }),
        gated() ? el('div', { class: 'warn-box', style: 'margin-top:8px', text: '未检测到任何拼音方案（万象 / 雾凇），请先在下面挑一套安装。' }) : null,
        !s.squirrelDeployable ? el('div', { class: 'warn-box', style: 'margin-top:8px', text: setupHint(s) }) : null,
        s.squirrelDeployable && s.squirrelLua === false ? el('div', { class: 'warn-box', style: 'margin-top:8px', text: `当前${frontName(s)}不带 lua 扩展，万象 / 雾凇的 lua 处理器跑不起来，请升级到较新版本。` }) : null,
      ]), { light: allOk ? 'ok' : 'warn', extra: src });
    }

    // 检查万象模型是否有新版本（对比本地 .gram 与上游 LTS 资产）。
    async function checkGrammarUpstream(showToast) {
      S.checkingGrammar = true;
      render();
      try {
        S.grammarUpstream = await api('GET', '/api/rime/grammar-upstream');
        grammarUpstreamCache = { at: Date.now(), value: S.grammarUpstream };
        if (showToast) {
          const g = S.grammarUpstream;
          if (g.remoteError) ui.toast('warn', `检查模型更新失败：${g.remoteError}`);
          else if (!g.installed) ui.toast('warn', '尚未安装万象模型');
          else if (g.upToDate) ui.toast('ok', '万象模型已是最新');
          else ui.toast('warn', '万象模型有新版本，可点「⬆ 更新万象模型」');
        }
      } catch (err) {
        if (showToast) ui.toast('warn', `检查模型更新失败：${err.message || err}`);
      }
      S.checkingGrammar = false;
      render();
    }

    function grammarUpstreamLine() {
      const g = S.grammarUpstream;
      if (!g) return el('div', { class: 'muted', style: 'margin-top:4px', text: '⟳ 检查中…' });
      if (g.remoteError) {
        return el('div', { class: 'warn-box', style: 'margin-top:4px', text: `检查失败：${g.remoteError} · 点「检查模型更新」重试` });
      }
      if (!g.installed) return el('div', { class: 'muted', style: 'margin-top:4px', text: '未安装 · 点上方安装' });
      const upDay = g.remoteUpdatedAt ? fmtDay(Date.parse(g.remoteUpdatedAt)) : '未知';
      if (g.upToDate === false) {
        return el('div', {
          class: 'warn-box', style: 'margin-top:4px',
          text: `⬆ 有新版本：上游 ${upDay}（${ctx.fmtSize(g.remoteSize)}）· 本地 ${fmtDay(g.localMtime)}（${ctx.fmtSize(g.localSize)}）· 点更新覆盖`,
        });
      }
      if (g.upToDate === true) {
        return el('div', { class: 'muted', style: 'margin-top:4px', text: `✓ 最新 · ${ctx.fmtSize(g.localSize)} · 本地 ${fmtDay(g.localMtime)} / 上游 ${upDay}` });
      }
      return el('div', { class: 'muted', style: 'margin-top:4px', text: `本地 ${fmtDay(g.localMtime)} · ${ctx.fmtSize(g.localSize)} · 上游大小未知` });
    }

    function distsCard() {
      const st = S.status || {};
      const envOk = !!(st.squirrelDeployable && st.squirrelLua !== false);
      return ui.card('拼音方案', el('div', {}, [
        !envOk ? el('div', {
          class: 'warn-box', style: 'margin-bottom:10px',
          text: st.squirrelDeployable
            ? `按钮已锁：当前${frontName(st)}缺 lua 扩展，升级后可用（见上方状态卡）。`
            : `按钮已锁：装好${frontName(st)}并确认能打字后才能安装，步骤见上方状态卡。`,
        }) : null,
        wanxiangRow(),
        el('div', { style: 'height:1px; background:var(--border); margin:10px 0' }),
        riceRow(),
        el('div', { class: 'muted', style: 'margin-top:10px', text: `下载后解压进 ${rimeDirLabel(st)} 并自动部署，压缩包不留。万象走官方整包，雾凇直接跟 main 分支；两套共用目录，同名文件可能被覆盖，安装前请完整备份用户目录；安装后检查 F4 选单与部署结果。根目录已有 *.custom.yaml 与 *.userdb 一般会保留。` }),
      ]));
    }

    function distRow(label, sel, installBtn, checkBtn, stateLine, upstreamLine) {
      return el('div', {
        style: 'display:flex; align-items:center; gap:8px; flex-wrap:wrap',
      }, [
        el('span', { style: 'width:32px; flex:none; font-weight:600', text: label }),
        sel,
        installBtn,
        checkBtn || null,
        el('div', { style: 'flex:1; min-width:220px' }, [stateLine, upstreamLine || null]),
      ]);
    }

    function distStateLine(text) {
      return el('div', { class: 'muted', style: 'margin-bottom:2px', text });
    }

    function distState(id, enabled, ready, extra) {
      if (enabled) return `已启用：${id}${extra || ''}`;
      if (ready) return `本地已有：${id}（未启用）`;
      return '未安装';
    }

    function distButtonTitle(kind, enabled, ready, upstream) {
      if (upstream) return upstream;
      if (enabled) return '从方案选单移除，本地文件保留，随时可再启用';
      if (ready) return '方案文件已在本地，只加入方案选单并置顶，不下载';
      const dir = rimeDirLabel(S.status || {});
      return kind === 'wanxiang'
        ? `下载官方整包并铺进 ${dir}，装完自动重新部署`
        : `拉取 main 分支最新快照并铺进 ${dir}`;
    }

    function distAction(kind, id, enabled, ready, upd) {
      if (upd || !ready) return { text: upd ? '⬆ 更新' : '⬇ 安装', primary: true, run: () => installDist(kind, id) };
      if (enabled) return { text: '关闭', primary: false, run: () => toggleDistLocal(kind, id, false) };
      return { text: '启用', primary: true, run: () => toggleDistLocal(kind, id, true) };
    }

    function installDist(kind, id) {
      if (kind === 'wanxiang') installWanxiang(id);
      else installRice(id);
    }

    async function toggleDistLocal(kind, id, enable) {
      const cfg = kind === 'wanxiang'
        ? { list: 'wanxiangEditions', param: 'edition', action: enable ? 'enable_wanxiang' : 'disable_wanxiang', noun: '万象' }
        : { list: 'riceSchemes', param: 'schema', action: enable ? 'enable_rice' : 'disable_rice', noun: '雾凇' };
      const item = ((S.appearance && S.appearance[cfg.list]) || []).find((e) => e.id === id);
      const labelText = item ? item.label : id;
      const ok = await ui.confirmDialog({
        title: `${enable ? '启用' : '关闭'}${cfg.noun}方案`, confirmLabel: enable ? '启用' : '关闭',
        body: el('div', {}, [
          el('p', { class: 'muted', text: `将「${labelText}」${enable ? '加入' : '从'}方案选单${enable ? '并置顶' : '移除'}，随后重新部署。` }),
          el('p', { class: 'muted section', text: enable
            ? '方案文件已在本地，这一步不下载整包；想拉取上游最新版本请用「⬆ 更新」。'
            : '只改方案选单，不删本地方案文件；之后想用点「启用」即可，不用重新下载。移除后 F4 里不再出现这套方案。' }),
        ]),
      });
      if (!ok) return;
      try { await ctx.runTask('rime', cfg.action, { [cfg.param]: id }); } catch { /* runTask 内部已 toast */ }
    }

    function wanxiangRow() {
      const st = S.status || {};
      const editions = (S.appearance && S.appearance.wanxiangEditions) || [];
      const w = S.wanxiang;
      const editionId = editions.some((e) => e.id === S.wanxiangEdition) ? S.wanxiangEdition : 'base';
      const chosenEdition = editions.find((e) => e.id === editionId);
      // 按「下拉框选中的这一套」判断：enabled=已在选单，ready=本地有主方案文件
      const enabled = chosenEdition
        ? !!chosenEdition.installed
        : !!(st.wanxiangSchema || (w && w.installed));
      const ready = chosenEdition
        ? !!chosenEdition.ready
        : !!(st.wanxiangSchema || (w && w.installed));
      const upd = enabled && !!(w && !w.remoteError && w.upToDate === false);
      const envOk = !!(st.squirrelDeployable && st.squirrelLua !== false);

      const sel = el('select', {
        style: 'max-width:300px',
        on: { change: (e) => { S.wanxiangEdition = e.target.value; render(); } },
      }, editions.map((e) => el('option', { value: e.id, text: e.label, selected: editionId === e.id })));
      const action = distAction('wanxiang', editionId, enabled, ready, upd);
      const upstream = upd ? `上游有新版本${w.latest ? `（${w.latest.tag}）` : ''}，点击下载并置顶` : '';
      const installBtn = el('button', {
        class: 'btn' + (action.primary ? ' btn--primary' : ''),
        type: 'button', disabled: !envOk,
        text: action.text,
        title: distButtonTitle('wanxiang', enabled, ready, upstream),
        on: { click: action.run },
      });
      const checkBtn = el('button', {
        class: 'btn', type: 'button',
        text: S.checkingWanxiang ? '⏳ 检测中…' : '⟳ 检查',
        disabled: S.checkingWanxiang,
        on: { click: () => checkWanxiang(true) },
      });
      const schemaId = (chosenEdition && chosenEdition.schema) || st.wanxiangSchema || (w && w.schema) || '';
      const stateLine = distStateLine(distState(schemaId, enabled, ready,
        st.wanxiangVersion ? `（v${st.wanxiangVersion}）` : ''));
      return distRow('万象', sel, installBtn, checkBtn, stateLine, wanxiangUpstreamLine());
    }

    function riceRow() {
      const st = S.status || {};
      const schemes = (S.appearance && S.appearance.riceSchemes) || [];
      const r = S.rice;
      const schemeId = schemes.some((e) => e.id === S.riceScheme) ? S.riceScheme : 'rime_ice';
      const chosenScheme = schemes.find((e) => e.id === schemeId);
      // 雾凇首次安装已把 8 套方案文件铺好：installed=已在选单，ready=本地文件齐全
      const enabled = chosenScheme
        ? !!chosenScheme.installed
        : !!(st.riceSchema || (r && r.installed));
      const ready = chosenScheme
        ? !!chosenScheme.ready
        : !!(r && r.installed);
      const upd = enabled && !!(r && !r.remoteError && r.upToDate !== true);
      const envOk = !!(st.squirrelDeployable && st.squirrelLua !== false);

      const sel = el('select', {
        style: 'max-width:300px',
        on: { change: (e) => { S.riceScheme = e.target.value; render(); } },
      }, schemes.map((e) => el('option', { value: e.id, text: e.label, selected: schemeId === e.id })));
      const action = distAction('rice', schemeId, enabled, ready, upd);
      const upstream = upd
        ? (r.upToDate === null
          ? `没有安装基线，点击重新拉取并建立（上游 ${r.latest ? r.latest.short : 'main'}）`
          : `上游有新提交${r.latest ? `（${r.latest.short}）` : ''}，点击拉取并置顶`)
        : '';
      const installBtn = el('button', {
        class: 'btn' + (action.primary ? ' btn--primary' : ''),
        type: 'button', disabled: !envOk,
        text: action.text,
        title: distButtonTitle('rice', enabled, ready, upstream),
        on: { click: action.run },
      });
      const checkBtn = el('button', {
        class: 'btn', type: 'button',
        text: S.checkingRice ? '⏳ 检测中…' : '⟳ 检查',
        disabled: S.checkingRice,
        on: { click: () => checkRice(true) },
      });
      const stateLine = distStateLine(distState(schemeId, enabled, ready,
        st.riceVersion ? `（词库 ${st.riceVersion}）` : ''));
      // 本机没有 git 就整块隐藏「检查上游版本」：既点了也没结果，不如不显示
      const canCheckUpstream = st.hasGit !== false;
      return distRow('雾凇', sel, installBtn, canCheckUpstream ? checkBtn : null, stateLine,
        canCheckUpstream ? riceUpstreamLine() : null);
    }

    function riceUpstreamLine() {
      const r = S.rice;
      if (!r) return el('div', { class: 'muted', style: 'margin-top:var(--space-2)', text: '⟳ 正在检查上游雾凇版本…' });
      if (r.remoteError) {
        // 缺 git 只是「比不了上游版本」，本地词库日期已经显示在上面了，不值得给一条黄色告警
        if (/git/i.test(String(r.remoteError))) {
          return el('div', { class: 'muted', style: 'margin-top:var(--space-2)', text: '版本比对需要 git（可选），本地词库可正常使用' });
        }
        return el('div', { class: 'warn-box', style: 'margin-top:var(--space-2)', text: `雾凇版本检查失败：${r.remoteError}（可点「检查雾凇版本」重试）` });
      }
      const up = (r.latest && r.latest.short) || '未知';
      const base = (r.baseline && r.baseline.short) || null;
      if (r.upToDate === false) {
        return el('div', {
          class: 'warn-box', style: 'margin-top:var(--space-2)',
          text: `⬆ 上游 main 有新提交：本地基线 ${base} → 上游 ${up}——点「⬆ 更新雾凇拼音」重新拉取。`,
        });
      }
      if (r.upToDate === true) {
        return el('div', { class: 'muted', style: 'margin-top:var(--space-2)', text: `✓ 已跟随上游 main 最新提交（${up}）` });
      }
      // 判不了就要明说：没基线（比如用别的方式装的）不能冒充「已是最新」
      if (!r.installed) {
        return el('div', { class: 'muted', style: 'margin-top:var(--space-2)', text: `未安装 · 上游 main ${up}` });
      }
      return el('div', {
        class: 'warn-box', style: 'margin-top:var(--space-2)',
        text: `已安装，但没有安装基线（大概是用别的方式装的），无法判断是否有新提交。上游 main ${up}——点「⬆ 更新」可建立基线。`,
      });
    }

    // 检查雾凇上游版本（服务端读一次远端 rime_ice.dict.yaml 的 version 行）。
    async function checkRice(showToast) {
      S.checkingRice = true;
      render();
      try {
        S.rice = await api('GET', '/api/rime/rice');
        riceCache = { at: Date.now(), value: S.rice };
        if (showToast) {
          const r = S.rice;
          if (r.remoteError) {
            if (/git/i.test(String(r.remoteError))) ui.toast('info', '版本比对需要 git，本地词库不受影响');
            else ui.toast('warn', `检查雾凇拼音版本失败：${r.remoteError}`);
          }
          else if (!r.installed) ui.toast('info', `尚未安装雾凇拼音（上游 main ${(r.latest && r.latest.short) || '未知'}）`);
          else if (r.upToDate === true) ui.toast('ok', '已跟随上游 main 最新提交');
          else if (r.upToDate === null) ui.toast('info', '没有安装基线，无法判断是否有更新（点「⬆ 更新」建立）');
          else ui.toast('warn', '上游 main 有新提交，可点「⬆ 更新雾凇拼音」');
        }
      } catch (err) {
        if (showToast) ui.toast('warn', `检查雾凇拼音版本失败：${err.message || err}`);
      }
      S.checkingRice = false;
      render();
    }

    async function installRice(schemeId) {
      const label = ((S.appearance && S.appearance.riceSchemes) || []).find((e) => e.id === schemeId);
      const labelText = (label || {}).label || schemeId;
      const ok = await ui.confirmDialog({
        title: '安装雾凇拼音', confirmLabel: '开始安装',
        body: el('div', {}, [
          el('p', { class: 'muted', text: `将从 GitHub 拉 main 分支最新快照解压到 ${rimeDirLabel(S.status || {})}，主方案「${labelText}」置顶，随后重新部署。` }),
          el('p', { class: 'muted section', text: '不用官方 release 包（已长期不发版）：装完会记下上游提交号，之后有新提交能提醒。' }),
          el('p', { class: 'muted section', text: '与万象共用目录：会覆盖 default.yaml 等同名文件，可能影响原有方案或选单。请先完整备份用户目录，安装后检查 F4 选单和部署结果。' }),
          el('p', { class: 'muted section', text: '根目录已有 *.custom.yaml 与 *.userdb 在复制发行包时会保留；其他自定义文件可能被覆盖。' }),
          el('p', { class: 'muted section', text: `装完按 F4 或 Ctrl+~ 选「${labelText}」。` }),
        ]),
      });
      if (!ok) return;
      try { await ctx.runTask('rime', 'install_rice', { schema: schemeId }, { confirm: true }); } catch { /* runTask 内部已 toast */ }
    }

    function wanxiangUpstreamLine() {
      const w = S.wanxiang;
      if (!w) return el('div', { class: 'muted', style: 'margin-top:var(--space-2)', text: '⟳ 正在检查上游万象版本…' });
      if (w.remoteError) {
        return el('div', { class: 'warn-box', style: 'margin-top:var(--space-2)', text: `万象版本检查失败：${w.remoteError}（可点「检查万象版本」重试）` });
      }
      const up = w.latest
        ? `${w.latest.tag}${w.latest.publishedAt ? `，${fmtDay(Date.parse(w.latest.publishedAt))}` : ''}`
        : '未知';
      if (w.upToDate === false) {
        return el('div', {
          class: 'warn-box', style: 'margin-top:var(--space-2)',
          text: `⬆ 万象拼音有新版本：上游 ${up}，本地 v${w.localVersion || '?'}——点「⬆ 更新万象拼音」覆盖安装。`,
        });
      }
      if (w.upToDate === true) {
        return el('div', { class: 'muted', style: 'margin-top:var(--space-2)', text: `✓ 万象拼音已是最新（${up}）` });
      }
      return el('div', { class: 'muted', style: 'margin-top:var(--space-2)', text: `本地 ${w.localVersion ? `v${w.localVersion}` : '未安装'} · 上游 ${up}` });
    }

    // 检查万象拼音上游版本（服务端会真的去 GitHub 查一次 release）。
    async function checkWanxiang(showToast) {
      S.checkingWanxiang = true;
      render();
      try {
        S.wanxiang = await api('GET', '/api/rime/wanxiang');
        wanxiangCache = { at: Date.now(), value: S.wanxiang };
        if (showToast) {
          const w = S.wanxiang;
          if (w.remoteError) ui.toast('warn', `检查万象拼音版本失败：${w.remoteError}`);
          else if (!w.installed) ui.toast('info', `尚未安装万象拼音（上游 ${w.latest ? w.latest.tag : '未知'}）`);
          else if (w.upToDate) ui.toast('ok', '万象拼音已是最新');
          else ui.toast('warn', '万象拼音有新版本，可点「⬆ 更新万象拼音」');
        }
      } catch (err) {
        if (showToast) ui.toast('warn', `检查万象拼音版本失败：${err.message || err}`);
      }
      S.checkingWanxiang = false;
      render();
    }

    async function installWanxiang(editionId) {
      const label = ((S.appearance && S.appearance.wanxiangEditions) || []).find((e) => e.id === editionId);
      const labelText = (label || {}).label || editionId;
      const ok = await ui.confirmDialog({
        title: '安装万象拼音', confirmLabel: '开始安装',
        body: el('div', {}, [
          el('p', { class: 'muted', text: `将下载「${labelText}」整包并解压到 ${rimeDirLabel(S.status || {})}，随后重新部署。` }),
          el('p', { class: 'muted section', text: '缺语法模型时（约 400MB）会顺带下载一次。' }),
          el('p', { class: 'muted section', text: '根目录已有 *.custom.yaml 与 *.userdb 在复制发行包时会保留；其余同名文件可能被覆盖，影响雾凇或方案选单。请先完整备份用户目录，安装后检查 F4 选单和部署结果。' }),
          el('p', { class: 'muted section', text: `装完按 F4 或 Ctrl+~ 选「${labelText}」。` }),
        ]),
      });
      if (!ok) return;
      try { await ctx.runTask('rime', 'install_wanxiang', { edition: editionId }, { confirm: true }); } catch { /* runTask 内部已 toast */ }
    }

    function grammarCard() {
      const models = (S.appearance && S.appearance.grammarModels) || [];
      const wanxiang = models.find((m) => m.name === 'wanxiang-lts-zh-hans.gram');
      const mdlUpd = hasNew(S.grammarUpstream);
      const g = S.grammarUpstream;
      const modelBtn = el('button', {
        class: 'btn' + ((!wanxiang || mdlUpd) ? ' btn--primary' : ''),
        type: 'button',
        text: !wanxiang ? '⬇ 安装万象模型' : (mdlUpd ? '⬆ 更新万象模型' : '更新万象模型'),
        disabled: !!wanxiang && !mdlUpd,   // 已装且上游没新版 → 不让点
        title: !wanxiang
          ? '下载万象 LTS 模型（约 400MB），万象拼音的整句语法依赖它'
          : mdlUpd
            ? `上游有新模型${g && g.remoteUpdatedAt ? `（${fmtDay(Date.parse(g.remoteUpdatedAt))}）` : ''}，点击下载覆盖`
            : g && g.remoteError
              ? '模型版本检查失败，无法判断是否有新版：可点「检查模型更新」重试'
              : g ? '已是最新版本，无需更新' : '正在检查上游模型版本…',
        on: { click: () => { ctx.runTask('rime', 'install_grammar', {}).catch(() => {}); } },
      });
      const modelLine = wanxiang
        ? el('span', { class: 'muted', style: 'font-size:12px', text: `已装 · ${ctx.fmtSize(wanxiang.size)}` })
        : el('span', { class: 'muted', style: 'font-size:12px', text: '未装' });

      const checkBtn = el('button', {
        class: 'btn', type: 'button',
        text: S.checkingGrammar ? '⏳ 检测中…' : '⟳ 检查模型更新',
        disabled: S.checkingGrammar,
        on: { click: () => checkGrammarUpstream(true) },
      });

      const schemes = (S.grammar && S.grammar.schemes) || [];
      return ui.card('语法模型', el('div', {}, [
        el('div', { class: 'row', style: 'gap:8px; align-items:center' }, [modelBtn, checkBtn, modelLine]),
        grammarUpstreamLine(),
        el('div', { class: 'muted', style: 'margin-top:6px', text: '同一个模型，按方案单独开关 · 只写各方案的 .custom.yaml，不动方案包' }),
        schemes.length
          ? el('div', {}, schemes.map((sc) => grammarSwitch(sc)))
          : el('div', { class: 'muted', text: '未装拼音方案' }),
      ]));
    }

    function grammarSwitch(sc) {
      const on = !!sc.enabled;
      const builtin = sc.source === 'builtin';
      const note = ({
        builtin: '自带',
        custom: '已开',
        'custom-off': '已关',
        none: '未开',
      })[sc.source] || '';
      const btn = el('button', {
        class: 'btn' + (on ? '' : ' btn--primary'),
        type: 'button',
        style: 'padding:2px 12px; font-size:12px',
        text: on ? '停用' : '启用',
        title: on
          ? (builtin ? '写 grammar: null 覆盖方案自带的 grammar（方案包不动）' : '删掉用户补丁里的 grammar 段')
          : '为该方案补上 grammar 段并重新部署',
        on: { click: () => toggleGrammar(sc) },
      });
      return el('div', {
        style: 'display:flex; align-items:center; gap:8px; min-height:26px; margin-top:2px',
      }, [
        el('span', { text: sc.name }),
        el('span', { class: 'muted', style: 'font-size:11px', text: note }),
        btn,
      ]);
    }

    async function toggleGrammar(sc) {
      const enable = !sc.enabled;
      const ok = await ui.confirmDialog({
        title: enable ? '启用语法模型' : '停用语法模型',
        confirmLabel: enable ? '启用' : '停用',
        body: el('div', {}, [
          el('p', { class: 'muted', text: `将${enable ? '启用' : '停用'}「${sc.name}」的语法模型，并重新部署。` }),
          el('p', { class: 'muted section', text: enable
            ? '把 grammar 段写进该方案的用户补丁；模型文件已下载才有效果。'
            : '写 grammar: null 覆盖方案里的 grammar 段，方案包本体不动，更新整包不会还原。' }),
        ]),
      });
      if (!ok) return;
      try { await ctx.runTask('rime', 'toggle_grammar', { schema: sc.id, enabled: enable }); } catch { /* runTask 已 toast */ }
    }

    // —— 词库（只更新 .dict.yaml，不动方案 / 皮肤 / 用户词库）——
    function dictCard() {
      const d = S.dict;
      const installed = !!(d && d.installed);
      const behind = !!(d && d.upToDate === false);
      const updateBtn = el('button', {
        class: 'btn' + (behind ? ' btn--primary' : ''),
        type: 'button',
        text: '更新词库',
        disabled: !installed,
        title: !installed
          ? '本地还没有雾凇词库，先在「拼音方案」里装一次雾凇拼音'
          : (behind ? '下载 main 快照，只覆盖 .dict.yaml（旧词典先备份），随后重新部署' : '重新拉一次上游词典并覆盖'),
        on: { click: () => updateDict() },
      });
      const checkBtn = el('button', {
        class: 'btn', type: 'button',
        text: S.checkingDict ? '⏳ 检测中…' : '⟳ 检查词库更新',
        disabled: S.checkingDict || !installed,
        on: { click: () => checkDict(true) },
      });
      return ui.card('词库', el('div', {}, [
        el('div', { class: 'row', style: 'gap:8px; align-items:center' }, [updateBtn, checkBtn,
          el('span', { class: 'muted', style: 'font-size:12px', text: installed
            ? `本地词库版本 ${d.version || '未知'}${d.syncAt ? ` · 同步于 ${fmtWhen(d.syncAt)}` : ''}`
            : '未安装（先装雾凇拼音）' })]),
        dictUpstreamLine(),
        el('div', { class: 'muted', style: 'margin-top:6px', text: '版本号是上游写进词典文件头的日期，上游加词不一定改它；是否最新看的是与上游文件的大小比对。只覆盖 *.dict.yaml / cn_dicts / en_dicts，方案文件、*.custom.yaml、用户词库都不动，旧词典自动备份。' }),
      ]));
    }

    function dictUpstreamLine() {
      const d = S.dict;
      if (!d) return el('div', { class: 'muted', style: 'margin-top:var(--space-2)', text: '⟳ 正在比对上游词库…' });
      if (d.error) {
        return el('div', { class: 'warn-box', style: 'margin-top:var(--space-2)', text: `词库版本检查失败：${d.error}（可点「检查词库更新」重试）` });
      }
      const upDate = d.upstream ? fmtDay(Date.parse(d.upstream.date)) : '未知';
      const total = d.diff ? d.diff.total : 0;
      if (d.upToDate === true) {
        return el('div', { class: 'muted', style: 'margin-top:var(--space-2)', text: `✓ 词库已是最新：${total} 个词典文件与上游逐字节一致。` });
      }
      if (d.upToDate === false) {
        const n = (d.diff.missing.length + d.diff.differ.length);
        return el('div', {
          class: 'warn-box', style: 'margin-top:var(--space-2)',
          text: `⬆ 上游词库有更新：${n} 个词典文件与上游不一致（缺 ${d.diff.missing.length} / 不同 ${d.diff.differ.length}）· 本地 ${d.version || '—'} · 上游 ${upDate}。点「更新词库」只覆盖词典文件。`,
        });
      }
      return el('div', { class: 'muted', style: 'margin-top:var(--space-2)', text: `本地 ${d.version || '—'} · 上游最近一次词库更新 ${upDate}` });
    }

    async function checkDict(showToast) {
      S.checkingDict = true;
      render();
      try {
        S.dict = await api('GET', '/api/rime/dict');
        dictCache = { at: Date.now(), value: S.dict };
        if (showToast) {
          const d = S.dict;
          if (d.error) ui.toast('warn', `检查词库版本失败：${d.error}`);
          else if (d.upToDate === false) ui.toast('warn', '上游词库有更新，可以点「更新词库」');
          else if (d.upToDate === true) ui.toast('ok', '词库已是最新（与上游逐文件一致）');
          else ui.toast('info', '无法判断词库版本');
        }
      } catch (err) {
        if (showToast) ui.toast('warn', `检查词库版本失败：${err.message || err}`);
      }
      S.checkingDict = false;
      render();
    }

    async function updateDict() {
      const d = S.dict || {};
      const ok = await ui.confirmDialog({
        title: '更新词库',
        confirmLabel: '下载并更新',
        body: el('div', {}, [
          el('p', { class: 'muted', text: `从 GitHub 拉 rime-ice main 快照，只把词典文件覆盖进 ${rimeDirLabel(S.status || {})}，然后重新部署。` }),
          el('p', { class: 'muted section', text: `本地当前 ${d.version || '未知'}${d.upstream ? ` · 上游 ${fmtDay(Date.parse(d.upstream.date))}` : ''}；旧词典会先备份到 .rimekit\\cache\\backup\\dict-<时间>` }),
          el('p', { class: 'muted section', text: '用户词库（*.userdb）、方案文件、你的 *.custom.yaml 都不会被覆盖。' }),
        ]),
      });
      if (!ok) return;
      try { await ctx.runTask('rime', 'update_dict', {}, { confirm: true }); } catch { /* runTask 内部已 toast */ }
    }

    // 皮肤网格
    function skinGrid() {
      const list = (S.skins && S.skins.schemes) || [];
      // 比 grid--4 更密：缩略图不需要 190px，一屏能看到更多款
      const grid = el('div', {
        class: 'grid',
        style: 'grid-template-columns:repeat(auto-fill, minmax(168px, 1fr)); gap:var(--space-3)',
      });
      for (const sk of list) grid.append(skinCard(sk));
      return ui.card(`外观 · 皮肤（${list.length} 款，候选窗预览）`, el('div', {}, [
        el('div', { class: 'muted', text: `按 ${cfgName(S.status || {})} 渲染：颜色、圆角、字号、编号与横竖排。棋盘格表示半透明底色。` }),
        grid,
      ]));
    }

    function skinCard(sk) {
      const selected = S.skin === sk.id;      // 蓝框：本次挑选
      const applied = S.appliedSkin === sk.id; // 徽章：配置里正在生效
      const btn = el('button', {
        class: 'card', type: 'button',
        style: 'text-align:left; width:100%; cursor:pointer; padding:var(--space-3);' + (selected ? CARD_SELECTED : ''),
        on: { click: () => { S.skin = sk.id; render(); } },
      }, [
        candidatePreview(sk),
        el('div', { class: 'row row--between', style: 'margin-top:4px; gap:var(--space-2)' }, [
          el('span', { class: 'nowrap', style: 'font-size:12px; overflow:hidden; text-overflow:ellipsis', text: sk.name }),
          applied ? ui.badge('当前使用', 'ok') : null,
        ]),
      ]);
      if (!sk.hasColors) btn.append(el('div', { class: 'muted', style: 'font-size:11px', text: '未定义该颜色，用中性色' }));
      return btn;
    }

    // 候选窗示意：按 squirrel.yaml 的真实字段渲染（颜色按区域取值 + 圆角 / 字号 / 编号 / 排列）。
    function candidatePreview(sk) {
      const c = (sk && sk.colors) || {};
      const m = (sk && sk.meta) || {};

      const inputText = pickColor(c.text) || 'rgba(90,90,90,1)';
      const candText = pickColor(c.candidateText) || inputText;
      const hiText = pickColor(c.hilitedCandidateText, c.hilitedText) || candText;
      const hiBack = pickColor(c.hilitedCandidateBack, c.hilitedBack) || 'rgba(0,122,255,0.16)';
      const comment = pickColor(c.comment) || 'rgba(140,140,140,1)';
      const label = pickColor(c.candidateLabel, c.label) || comment;
      const hiLabel = pickColor(c.hilitedCandidateLabel) || label;
      const border = pickColor(c.border) || 'rgba(0,0,0,0.10)';

      // 字号：以 font_point 为基准缩到缩略图尺寸（16pt → 10px），保持比例但不占版面
      const fs = clamp(Math.round((m.fontPoint || 16) * 0.62), 8, 12);
      const labelFs = clamp(Math.round((m.labelFontPoint || (m.fontPoint || 16) * 0.72) * 0.62), 7, fs);
      const radius = Number.isFinite(m.cornerRadius) ? clamp(m.cornerRadius, 0, 8) : 3;
      const bw = Number.isFinite(m.borderWidth) ? clamp(m.borderWidth, 0, 3) : 0;
      const bh = Number.isFinite(m.borderHeight) ? clamp(m.borderHeight, 0, 8) : 0;
      // Squirrel 用 candidate_list_layout，Weasel 用 horizontal（false = 竖向候选），两种都认
      const stacked = m.candidateListLayout === 'stacked' || m.horizontal === false;
      // 编号格式两代语法都要认：老版 `%c %@`，新版 `[label]. [candidate]`
      const fmt = String(m.candidateFormat || '');
      const showLabel = fmt ? (fmt.includes('%c') || fmt.includes('[label]')) : true;
      // inline_preedit=true 时拼音显示在「键入位置」（候选窗之外），窗内只有候选 —— 与真实一致
      const preeditOutside = m.inlinePreedit !== false;

      const padX = Math.round(fs * 0.55);
      const padY = Math.round(fs * 0.32);
      const gapX = Math.round(fs * 0.4);
      const gapY = Math.round(fs * 0.12);

      const preedit = el('span', {
        style: `color:${inputText}; font-size:${fs}px; opacity:.8; white-space:nowrap`,
        text: 'ni hao',
      });

      // 3 个候选足够看出「未选中 / 选中 / 编号」三套颜色，再多只是撑高卡片
      const words = ['你好', '尼号', '你'];
      const items = words.map((w, i) => {
        const sel = i === 0;
        return el('span', {
          style: [
            'display:inline-flex', 'align-items:baseline',
            `gap:${Math.max(2, Math.round(fs * 0.18))}px`,
            `padding:0 ${Math.round(fs * 0.24)}px`,
            `border-radius:${Math.max(radius - 2, 1)}px`,
            `background:${sel ? hiBack : 'transparent'}`,
          ].join(';'),
        }, [
          showLabel ? el('span', { style: `color:${sel ? hiLabel : label}; font-size:${labelFs}px; opacity:.9`, text: String(i + 1) }) : null,
          el('span', { style: `color:${sel ? hiText : candText}; font-size:${fs}px`, text: w }),
        ]);
      });

      // 页码：真实候选窗常有，同时让 comment 色在预览里可见
      const pager = el('span', {
        style: `margin-left:auto; color:${comment}; font-size:${labelFs}px; opacity:.85; white-space:nowrap`,
        text: '3/12',
      });

      const rowStyle = stacked
        ? `display:flex; flex-direction:column; align-items:flex-start; gap:${gapY}px`
        : `display:flex; flex-wrap:wrap; align-items:baseline; gap:${gapY}px ${gapX}px`;

      const row = el('div', { style: rowStyle }, [...items, pager]);
      const body = preeditOutside
        ? [row]
        : [preedit, el('div', { style: `height:${gapY}px` }), row];

      const win = el('div', {
        style: [
          `background:${cssColor(c.back) || 'rgba(255,255,255,0.96)'}`,
          `border-radius:${radius}px`,
          `padding:${padY}px ${padX}px`,
          bw > 0 ? `border:${bw}px solid ${border}` : '',
          bh > 0
            ? `box-shadow:0 ${Math.min(bh, 6)}px ${Math.min(bh * 2, 12)}px rgba(0,0,0,.2)`
            : 'box-shadow:0 1px 2px rgba(0,0,0,.12)',
          `font-family:${m.fontFace ? String(m.fontFace).split(',')[0].trim() : 'inherit'}`,
          'overflow:hidden',
        ].filter(Boolean).join(';'),
      }, body);

      // 棋盘格底：半透明皮肤（0xee……）能看出叠色，而不是被死白底吃掉
      return el('div', { style: PREVIEW_BG }, [
        preeditOutside
          ? el('div', { style: `color:${inputText}; font-size:${fs}px; opacity:.8; margin:0 0 3px 2px; white-space:nowrap`, text: 'ni hao' })
          : null,
        win,
      ]);
    }

    // 布局 + 应用外观
    function layoutPreview(l) {
      const stacked = l.layout === 'stacked';
      const vertical = l.orientation === 'vertical';
      const words = ['你好', '词典', '输入'];
      const items = words.map((w, i) => el('span', {
        style: [
          'display:inline-flex', 'align-items:center', 'gap:2px',
          'padding:1px 3px', 'border-radius:3px',
          vertical ? 'writing-mode:vertical-rl; text-orientation:upright' : '',
          i === 0 ? 'background:color-mix(in srgb, var(--accent) 20%, transparent)' : '',
        ].filter(Boolean).join(';'),
      }, [
        el('span', { style: 'font-size:8px; opacity:.45', text: String(i + 1) }),
        el('span', {
          style: vertical
            ? 'font-size:11px; line-height:1.15; max-height:30px'
            : 'font-size:11px; line-height:1.25',
          text: w,
        }),
      ]));
      return el('div', { style: PREVIEW_BG }, [
        el('div', {
          style: 'background:var(--bg-elev); border:1px solid var(--border); border-radius:4px; padding:4px 5px; min-height:28px; display:flex;',
        }, [
          el('div', {
            style: stacked
              ? 'display:flex; flex-direction:column; align-items:flex-start; gap:2px'
              : 'display:flex; flex-wrap:wrap; align-items:flex-start; gap:4px',
          }, items),
        ]),
      ]);
    }

    function appearanceCard() {
      const grid = el('div', {
        class: 'grid',
        style: 'grid-template-columns:repeat(auto-fill, minmax(150px, 1fr)); gap:var(--space-3)',
      });
      for (const l of (S.appearance && S.appearance.layouts) || []) {
        const selected = S.layoutIdx === l.index;       // 蓝框：本次挑选
        const applied = S.appliedLayoutIdx === l.index; // 徽章：正在生效
        grid.append(el('button', {
          class: 'card', type: 'button',
          style: 'text-align:left; cursor:pointer; padding:var(--space-3);' + (selected ? CARD_SELECTED : ''),
          on: { click: () => { S.layoutIdx = l.index; render(); } },
        }, [
          layoutPreview(l),
          el('div', { class: 'row row--between', style: 'margin-top:4px' }, [
            el('span', { class: 'muted', style: 'font-size:11px', text: String(l.index) }),
            applied ? ui.badge('当前', 'ok') : null,
          ]),
        ]));
      }
      return ui.card('外观 · 布局（4 种）', el('div', {}, [
        el('div', { class: 'muted', text: '点缩略图切换候选排列方式与文字方向。' }),
        grid,
        el('div', { class: 'row section' }, [
          el('button', { class: 'btn btn--primary', type: 'button', text: '应用外观（预览 diff）', on: { click: applyAppearance } }),
          el('span', { class: 'muted', text: `将写入：皮肤 ${S.skin || '—'} · 布局 ${S.layoutIdx || '—'}` }),
        ]),
      ]));
    }

    // —— 自定义外观（颜色 / 字号 / 圆角）——
    // 后端字段名 → 预览用的短键（与 /api/rime/skins 的 colors 结构对齐）
    const CUSTOM_SHORT = {
      back_color: 'back', border_color: 'border', text_color: 'text',
      hilited_text_color: 'hilitedText', candidate_text_color: 'candidateText',
      hilited_candidate_text_color: 'hilitedCandidateText', hilited_back_color: 'hilitedBack',
      hilited_candidate_back_color: 'hilitedCandidateBack', comment_text_color: 'comment',
      hilited_comment_text_color: 'hilitedComment', label_color: 'label',
      candidate_label_color: 'candidateLabel', hilited_candidate_label_color: 'hilitedCandidateLabel',
    };
    let customDraft = null;

    /** 表单草稿：首次进入从服务端值拷一份，之后只在「基准皮肤变了」时重置。 */
    function draftOf() {
      const c = (S.appearance && S.appearance.custom) || null;
      if (!c) return null;
      if (!customDraft || customDraft.__base !== c.base) {
        customDraft = {
          __base: c.base,
          colors: { ...c.colors },
          nums: { ...c.nums },
          fonts: { ...(c.fonts || {}) },
          alpha: c.alpha,
        };
      }
      return customDraft;
    }

    const hexToRime = (hex, alpha) => {
      const h = String(hex || '#CCCCCC').replace('#', '');
      const a = Math.round(clamp(Number(alpha) || 0, 0, 1) * 255).toString(16).padStart(2, '0').toUpperCase();
      return `0x${a}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase();
    };

    /** 用草稿拼一个「假皮肤」喂给 candidatePreview，边调边看效果。 */
    function draftSkin() {
      const d = draftOf();
      if (!d) return null;
      const colors = {};
      for (const [field, short] of Object.entries(CUSTOM_SHORT)) {
        const hex = d.colors[field];
        if (!/^#[0-9a-fA-F]{6}$/.test(String(hex || ''))) continue;
        colors[short] = { hex, alpha: field === 'back_color' ? d.alpha / 100 : 1, valid: true };
      }
      const layoutDef = ((S.appearance && S.appearance.layouts) || []).find((l) => l.index === S.appliedLayoutIdx) || null;
      return {
        id: 'draft', name: (S.appearance.custom && S.appearance.custom.schemeName) || '自定义',
        hasColors: true, colors,
        meta: {
          fontPoint: d.nums.font_point,
          labelFontPoint: d.nums.label_font_point,
          fontFace: d.fonts && d.fonts.font_face,
          cornerRadius: d.nums.corner_radius,
          borderWidth: d.nums.border_width,
          horizontal: layoutDef ? layoutDef.horizontal : undefined,
          verticalText: layoutDef ? layoutDef.verticalText : undefined,
        },
      };
    }

    function customCard() {
      const c = S.appearance && S.appearance.custom;
      if (!c) return null;
      const d = draftOf();
      const touch = () => { /* 输入时不重渲染，避免光标丢失；change 时才重建 */ };

      const colorGrid = el('div', {
        class: 'grid',
        style: 'grid-template-columns:repeat(auto-fill, minmax(196px, 1fr)); gap:8px var(--space-3)',
      });
      for (const f of c.colorFields) {
        const hex = d.colors[f.field] || '#CCCCCC';
        const swatch = el('input', {
          type: 'color', value: hex,
          style: 'width:30px; height:22px; padding:0; border:1px solid var(--border); border-radius:4px; background:none; cursor:pointer',
          on: {
            input: (e) => { d.colors[f.field] = String(e.target.value).toUpperCase(); touch(); },
            change: () => render(),
          },
        });
        const code = el('span', {
          class: 'mono', style: 'font-size:11px; color:var(--fg-muted)',
          text: hex.toUpperCase(),
        });
        colorGrid.append(el('div', { style: 'display:flex; align-items:center; gap:6px' }, [
          swatch,
          el('div', { style: 'min-width:0' }, [
            el('div', { style: 'font-size:12px; white-space:nowrap', text: f.label }),
            code,
          ]),
        ]));
      }

      const numRow = el('div', { class: 'row', style: 'gap:var(--space-4); flex-wrap:wrap' });
      for (const n of c.numFields) {
        numRow.append(el('label', { style: 'display:flex; align-items:center; gap:6px; font-size:12px' }, [
          el('span', { class: 'muted', text: n.label }),
          el('input', {
            type: 'number', min: String(n.min), max: String(n.max), step: '1',
            value: String(d.nums[n.field]),
            style: 'width:64px; padding:3px 6px; border:1px solid var(--border); border-radius:4px; background:var(--bg-elev); color:inherit',
            on: {
              input: (e) => { d.nums[n.field] = Number(e.target.value); touch(); },
              change: () => render(),
            },
          }),
          el('span', { class: 'muted', style: 'font-size:11px', text: n.unit }),
        ]));
      }

      const alphaRow = el('label', { style: 'display:flex; align-items:center; gap:8px; font-size:12px; margin-top:var(--space-2)' }, [
        el('span', { class: 'muted', text: '背景不透明度' }),
        el('input', {
          type: 'range', min: '0', max: '100', step: '1', value: String(d.alpha),
          style: 'width:180px',
          on: {
            input: (e) => { d.alpha = Number(e.target.value); alphaVal.textContent = `${d.alpha}%`; },
            change: () => render(),
          },
        }),
        (() => { const v = el('span', { class: 'mono', style: 'font-size:11px', text: `${d.alpha}%` }); return v; })(),
      ]);
      // 让滑块的百分数能实时变（不重渲染也能看到数字）
      const alphaVal = alphaRow.children[2];

      // 字体：候选 / 编号 / 注释，输入框 + 本机字体下拉（datalist），改完即时换预览字体
      const fontRow = el('div', { class: 'row', style: 'gap:var(--space-4); flex-wrap:wrap' });
      const fontAttr = {
        list: 'rimekit-fonts', placeholder: 'Microsoft YaHei',
        style: 'width:190px; padding:3px 6px; border:1px solid var(--border); border-radius:4px; background:var(--bg-elev); color:inherit',
      };
      for (const f of (c.fontFields || [])) {
        fontRow.append(el('label', { style: 'display:flex; align-items:center; gap:6px; font-size:12px' }, [
          el('span', { class: 'muted', text: f.label }),
          el('input', {
            type: 'text', value: String(d.fonts[f.field] || ''), ...fontAttr,
            on: {
              input: (e) => { d.fonts[f.field] = String(e.target.value); },
              change: () => render(),
            },
          }),
        ]));
      }
      fontRow.append(el('span', { class: 'muted', style: 'font-size:11px', text: '（下拉是本机已装字体，也可手输）' }));
      const fontDatalist = el('datalist', { id: 'rimekit-fonts' });
      for (const name of (c.fontList || [])) fontDatalist.append(el('option', { value: name }));

      const preview = draftSkin();
      return ui.card(`外观 · 自定义（基于 ${c.base}）`, el('div', {}, [
        el('div', { class: 'muted', text: `改完会在 ${customName(S.status || {})} 里生成一款「${c.schemeName}」皮肤并设为当前，随后自动重新部署；原有皮肤不受影响，随时能在上面点回任意一款。` }),
        preview ? el('div', { style: 'display:flex; gap:var(--space-3); align-items:center; margin:var(--space-3) 0' }, [
          el('div', { style: 'min-width:230px' }, [candidatePreview(preview)]),
          el('span', { class: 'muted', style: 'font-size:12px', text: '实时预览（随下面的颜色 / 数值 / 字体变化）' }),
        ]) : null,
        colorGrid,
        el('div', { class: 'muted section', style: 'font-size:12px', text: '字体（写 style/font_face、label_font_face、comment_font_face，对本皮肤生效）' }),
        fontRow,
        fontDatalist,
        el('div', { class: 'muted section', style: 'font-size:12px', text: '字号 / 圆角 / 边框（写 style 与 style.layout，对所有皮肤生效）' }),
        numRow,
        alphaRow,
        el('div', { class: 'row section' }, [
          el('button', { class: 'btn btn--primary', type: 'button', text: '应用自定义外观', on: { click: applyCustom } }),
          el('span', { class: 'muted', text: c.active ? '当前正在使用自定义外观 ✓' : `将写入 ${Object.keys(d.colors).length + c.numFields.length + 3} 个键 · 皮肤切换为 ${c.schemeName}` }),
        ]),
      ]));
    }

    async function applyCustom() {
      const c = S.appearance && S.appearance.custom;
      const d = draftOf();
      if (!c || !d) return;
      const prefix = `preset_color_schemes/${c.schemeId}`;
      const lines = [{ type: 'same', text: 'patch:' }];
      lines.push({ type: 'add', text: `    "${prefix}/name": ${c.schemeName}` });
      lines.push({ type: 'add', text: `    "${prefix}/color_format": abgr` });
      for (const [field, hex] of Object.entries(d.colors)) {
        const a = field === 'back_color' ? d.alpha / 100 : 1;
        lines.push({ type: 'add', text: `    "${prefix}/${field}": ${hexToRime(hex, a)}` });
      }
      for (const n of c.numFields) {
        const key = n.field === 'corner_radius' || n.field === 'border_width'
          ? `style/layout/${n.field}` : `style/${n.field}`;
        lines.push({ type: 'add', text: `    "${key}": ${d.nums[n.field]}` });
      }
      for (const f of (c.fontFields || [])) {
        const key = `style/${f.field}`;
        lines.push({ type: 'add', text: `    "${key}": "${d.fonts[f.field] || ''}"` });
      }
      lines.push({ type: 'add', text: `    "style/color_scheme": ${c.schemeId}` });
      lines.push({ type: 'add', text: `    "style/color_scheme_dark": ${c.schemeId}` });

      const ok = await ui.confirmDialog({
        title: `写入自定义外观到 ${customName(S.status || {})}`,
        confirmLabel: '写入并部署',
        body: el('div', {}, [
          el('p', { class: 'muted', text: `写入 ${rimeDirLabel(S.status || {})}，随后执行重新部署。需要留底请先备份。` }),
          el('div', { class: 'muted section', text: '将写入的 patch：' }),
          ui.diffView(lines),
        ]),
      });
      if (!ok) return;
      try {
        await ctx.runTask('rime', 'apply_custom_appearance', {
          base: c.base, colors: d.colors, nums: d.nums, fonts: d.fonts, alpha: d.alpha,
        }, { confirm: true });
      } catch { /* runTask 内部已 toast */ }
    }

    async function applyAppearance() {      const layoutDef = ((S.appearance && S.appearance.layouts) || []).find((l) => l.index === S.layoutIdx) || null;
      const skin = S.skin || '';
      if (!skin && !layoutDef) { ui.toast('warn', '未选择皮肤或布局'); return; }
      const ok = await ui.confirmDialog({
        title: `确认写入 ${customName(S.status || {})}`, confirmLabel: '确认写入',
        body: el('div', {}, [
          el('p', { class: 'muted', text: `写入 ${rimeDirLabel(S.status || {})} 下的 ${customName(S.status || {})}；需要留底请先备份。` }),
          el('div', { class: 'muted section', text: '将写入的 patch（依据 patch_yaml 语义生成）：' }),
          ui.diffView(buildPreview(skin, layoutDef)),
        ]),
      });
      if (ok) { try { await ctx.runTask('rime', 'apply_appearance', { skin, layout: S.layoutIdx }, { confirm: true }); } catch { /* runTask 内部已 toast */ } }
    }

    /** 由「确定性 patch 语义 + 当前值」构造 diff 预览（无独立 preview 端点）。 */
    function buildPreview(skin, layoutDef) {
      const cur = (S.appearance && S.appearance.current) || {};
      const lines = [{ type: 'same', text: 'patch:' }];
      const pair = (key, oldV, newV) => {
        if (newV == null || newV === '') return;
        if (oldV === newV) { lines.push({ type: 'same', text: `    "${key}": ${newV}` }); return; }
        if (oldV) lines.push({ type: 'del', text: `    "${key}": ${oldV}` });
        lines.push({ type: 'add', text: `    "${key}": ${newV}` });
      };
      if (skin) { pair('style/color_scheme', cur.skin, skin); pair('style/color_scheme_dark', cur.skin, skin); }
      if (layoutDef) {
        if (isWin(S.status || {})) {
          // Weasel 只有这两个布尔键
          pair('style/horizontal', cur.horizontal == null ? null : String(cur.horizontal), String(layoutDef.horizontal));
          pair('style/vertical_text', cur.verticalText == null ? null : String(cur.verticalText), String(layoutDef.verticalText));
        } else {
          pair('style/candidate_list_layout', cur.layout, layoutDef.layout);
          pair('style/text_orientation', cur.orientation, layoutDef.orientation);
        }
      }
      return lines;
    }

    // 工具
    const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
    /** {hex,alpha} → rgba()（后端已把 Rime 的 BGR 转成 #RRGGBB，这里只做合成）。 */
    function cssColor(c) {
      if (!c || typeof c.hex !== 'string' || !c.valid) return null;
      const h = c.hex.replace('#', '');
      const r = parseInt(h.slice(0, 2), 16); const g = parseInt(h.slice(2, 4), 16); const b = parseInt(h.slice(4, 6), 16);
      const a = typeof c.alpha === 'number' ? c.alpha : 1;
      return `rgba(${r}, ${g}, ${b}, ${a})`;
    }
    /** 取第一个有效颜色：候选缺失时按级回退（而不是一律灰），把回退链写成一次遍历。 */
    function pickColor(...candidates) {
      for (const c of candidates) { const s = cssColor(c); if (s) return s; }
      return null;
    }
    function layoutIndexOf(layouts, layout, orientation) {
      const hit = (layouts || []).find((l) => l.layout === layout && l.orientation === orientation);
      return hit ? hit.index : 1; // 未知 → 默认 1
    }

    // 任务结束后刷新状态。
    ctx.on('done', async (t) => {
      if (!t || t.module !== 'rime') return;
      const modelChanged = t.action === 'install_grammar' && t.status === 'ok';
      const wanxiangChanged = t.action === 'install_wanxiang' && t.status === 'ok';
      const riceChanged = t.action === 'install_rice' && t.status === 'ok';
      // 结论和缓存一起作废，load() 会自动复检（否则刚更新完还挂着「有新版本」）
      if (modelChanged || wanxiangChanged) { S.grammarUpstream = null; grammarUpstreamCache = { at: 0, value: null }; }
      if (wanxiangChanged) { S.wanxiang = null; wanxiangCache = { at: 0, value: null }; }
      if (riceChanged) { S.rice = null; riceCache = { at: 0, value: null }; }
      if (t.action === 'update_dict' && t.status === 'ok') { S.dict = null; dictCache = { at: 0, value: null }; }
      await load();
    });

    load();
  },

  unmount() { /* 订阅由 app.js 统一回收 */ },
};
