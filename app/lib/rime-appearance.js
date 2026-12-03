// Rime 外观解析（纯函数，零依赖、无副作用）
//
// ★ Windows 移植：Weasel 没有 candidate_list_layout / text_orientation，
//   只有 style/horizontal（候选项横排）与 style/vertical_text（文字竖排）。
//   这里把两种写法都认，并统一换算成 layout / orientation，前端预览逻辑不必分平台。

/** 三个外观字段的扁平写法提取正则（与 patchYaml 写入的键一一对应）。 */
const SKIN_RE = /style\/color_scheme\b["']?\s*:\s*["']?([\w-]+)/;
const LAYOUT_RE = /style\/candidate_list_layout["']?\s*:\s*["']?([\w-]+)/;
const ORIENTATION_RE = /style\/text_orientation["']?\s*:\s*["']?([\w-]+)/;
/** Weasel 写法：布尔值 */
const HORIZONTAL_RE = /style\/horizontal["']?\s*:\s*["']?(true|false|1|0|yes|no|on|off)/i;
const VERTICAL_TEXT_RE = /style\/vertical_text["']?\s*:\s*["']?(true|false|1|0|yes|no|on|off)/i;

// 在嵌套写法（`style:` 块下的同名子键）里取值。
function getNested(body, child) {
  const lines = body.split('\n');
  const parentRe = /^(\s*)style\s*:/;
  const childRe = new RegExp(`^\\s*${child}\\s*:\\s*["']?([\\w-]+)`);
  for (let i = 0; i < lines.length; i += 1) {
    const pm = parentRe.exec(lines[i]);
    if (!pm) continue;
    const baseLen = pm[1].length;
    for (let j = i + 1; j < lines.length; j += 1) {
      const line = lines[j];
      if (line.trim() === '') continue;
      const ind = /^\s*/.exec(line)[0];
      if (ind.length <= baseLen) break;               // 块结束
      const cm = childRe.exec(line);
      if (cm) return cm[1];
    }
  }
  return null;
}

const asBool = (s) => (/^(true|1|yes|on)$/i.test(String(s || '')));

// 解析当前外观。
export function parseRimeAppearance(text) {
  const body = String(text == null ? '' : text)
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n');
  const get = (re) => {
    const m = re.exec(body);
    return m ? m[1] : null;
  };

  let layout = get(LAYOUT_RE) || getNested(body, 'candidate_list_layout');
  let orientation = get(ORIENTATION_RE) || getNested(body, 'text_orientation');

  // Weasel 的布尔写法 → 统一成 Squirrel 的字符串写法
  const horizontalRaw = get(HORIZONTAL_RE) || getNested(body, 'horizontal');
  const verticalTextRaw = get(VERTICAL_TEXT_RE) || getNested(body, 'vertical_text');
  const horizontal = horizontalRaw == null ? null : asBool(horizontalRaw);
  const verticalText = verticalTextRaw == null ? null : asBool(verticalTextRaw);

  if (layout === null && horizontal !== null) layout = horizontal ? 'linear' : 'stacked';
  // Weasel 下 vertical_text 不缺省写也有默认值 false，所以只要见到 horizontal 就补齐 orientation，
  // 否则状态卡会显示「linear / —」
  if (orientation === null && horizontal !== null) orientation = verticalText ? 'vertical' : 'horizontal';

  return {
    skin: get(SKIN_RE) || getNested(body, 'color_scheme'),
    layout,
    orientation,
    // Weasel 专有：给预览与「当前选中」判定用（Squirrel 下恒为 null）
    horizontal,
    verticalText,
  };
}
