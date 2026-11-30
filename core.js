
/* 两端对齐 → 左对齐 + 统一词距（浏览器端核心算法）
 * 输入：内容流字符串（latin1）
 * 输出：改写后的内容流字符串
 */
(function (root) {
  'use strict';

  const SPACE_GID = '0003';
  const TM_RE = /([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+Tm/;
  const TF_RE = /\/(\w+)\s+([\d.]+)\s+Tf/;
  const TJ_RE = /\[(.*?)\]\s*TJ/gs;
  const HEX_RE = /<([0-9A-Fa-f]+)>/g;

  function parseBlocks(str) {
    const out = [];
    const btRe = /BT([\s\S]*?)ET/g;
    let m;
    while ((m = btRe.exec(str)) !== null) {
      const body = m[1];
      const tm = TM_RE.exec(body);
      const tf = TF_RE.exec(body);
      let tj = null;
      TJ_RE.lastIndex = 0;
      tj = TJ_RE.exec(body);
      if (!tm || !tf || !tj) continue;
      const gids = [];
      let h;
      HEX_RE.lastIndex = 0;
      while ((h = HEX_RE.exec(tj[1])) !== null) gids.push(h[1]);
      // tm 在 body 中的位置 -> 全局绝对位置
      const tmIdx = body.indexOf(tm[0]);
      out.push({
        x: parseFloat(tm[5]),
        y: parseFloat(tm[6]),
        font: tf[1],
        size: parseFloat(tf[2]),
        gids: gids,
        tmStart: m.index + 2 + tmIdx,
        tmEnd: m.index + 2 + tmIdx + tm[0].length,
        tmRaw: tm[0],
      });
    }
    return out;
  }

  function rowsOf(blocks) {
    const map = new Map();
    for (const b of blocks) {
      const key = Math.round(b.y * 100) / 100;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(b);
    }
    for (const row of map.values()) row.sort((a, b) => a.x - b.x);
    return map;
  }

  function isSpaceBlock(b) {
    return b.gids.length === 1 && b.gids[0].toLowerCase() === SPACE_GID;
  }

  // 第一遍：统计每种 (font,size) 的空格 gap
  function collectGaps(streams) {
    const gaps = new Map();
    for (const str of streams) {
      const rows = rowsOf(parseBlocks(str));
      for (const row of rows.values()) {
        for (let i = 0; i < row.length - 1; i++) {
          const b = row[i];
          const n = row[i + 1];
          if (isSpaceBlock(b) && n.gids[0] && n.gids[0].toLowerCase() !== SPACE_GID) {
            const key = b.font + '@' + Math.round(b.size * 10) / 10;
            if (!gaps.has(key)) gaps.set(key, []);
            gaps.get(key).push(n.x - b.x);
          }
        }
      }
    }
    return gaps;
  }

  function targetsFromGaps(gaps, percentile) {
    const t = new Map();
    for (const [key, vals0] of gaps) {
      if (!vals0.length) continue;
      const vals = vals0.slice().sort((a, b) => a - b);
      const idx = Math.min(vals.length - 1, Math.floor(vals.length * percentile / 100));
      t.set(key, vals[idx]);
    }
    return t;
  }

  function setTmX(raw, newX) {
    // 只替换第 5 个数字（x），保留原始前后空白/换行
    const m = TM_RE.exec(raw);
    if (!m) return raw;
    let pos = m.index;
    for (let g = 1; g <= 4; g++) pos = raw.indexOf(m[g], pos) + m[g].length;
    const idx = raw.indexOf(m[5], pos);
    if (idx < 0) return raw;
    return raw.slice(0, idx) + newX.toFixed(6) + raw.slice(idx + m[5].length);
  }

  function fixStream(str, targets) {
    const blocks = parseBlocks(str);
    if (!blocks.length) return { text: str, spaces: 0, maxDelta: 0 };
    const rows = rowsOf(blocks);
    // 收集所有 (start,end,replacement)，从后往前应用
    const edits = [];
    let spaces = 0, maxDelta = 0;
    for (const row of rows.values()) {
      let offset = 0;
      for (let i = 0; i < row.length; i++) {
        const b = row[i];
        const offsetBefore = offset;
        if (isSpaceBlock(b) && i + 1 < row.length && row[i + 1].gids[0] &&
            row[i + 1].gids[0].toLowerCase() !== SPACE_GID) {
          const key = b.font + '@' + Math.round(b.size * 10) / 10;
          const target = targets.get(key);
          if (target !== undefined && Number.isFinite(target)) {
            const delta = target - (row[i + 1].x - b.x);
            offset += delta;
            spaces++;
            if (Math.abs(delta) > maxDelta) maxDelta = Math.abs(delta);
          }
        }
        if (Math.abs(offsetBefore) > 1e-6) {
          const nx = b.x + offsetBefore;
          edits.push({ s: b.tmStart, e: b.tmEnd, r: setTmX(b.tmRaw, nx) });
        }
      }
    }
    edits.sort((a, b) => b.s - a.s);
    let out = str;
    for (const ed of edits) out = out.slice(0, ed.s) + ed.r + out.slice(ed.e);
    return { text: out, spaces, maxDelta };
  }

  // 对外主入口：streams = [内容流字符串], percentile = 5~30
  function justifyStreams(streams, percentile) {
    const p = typeof percentile === 'number' ? percentile : 12;
    const gaps = collectGaps(streams);
    const targets = targetsFromGaps(gaps, p);
    const results = streams.map(s => fixStream(s, targets));
    let maxDelta = 0;
    for (const r of results) if (r.maxDelta > maxDelta) maxDelta = r.maxDelta;
    return {
      streams: results.map(r => r.text),
      stats: {
        spaces: results.reduce((a, r) => a + r.spaces, 0),
        maxDelta: maxDelta,
        targets: Object.fromEntries(targets),
      },
    };
  }

  const api = { parseBlocks, rowsOf, collectGaps, targetsFromGaps, fixStream, justifyStreams };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.JustifyCore = api;
})(typeof window !== 'undefined' ? window : globalThis);

