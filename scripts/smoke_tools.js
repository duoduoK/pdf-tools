#!/usr/bin/env node
/**
 * 单工具冒烟驱动：用无头 Chrome 跑指定的一个工具，把产物存下来。
 * 改造前后各跑一次，用 scripts/cmp_pdf.py 比对，就是这个项目的回归手段。
 *
 * 用法：
 *   node scripts/smoke_tools.js --tool unfold --pdf ~/in.pdf --out /tmp/base
 *   node scripts/smoke_tools.js --tool a4tob5 --set size=a5 --set place=center ...
 *
 * 依赖：puppeteer-core（隔离工作区）+ 本机 Chrome + 8770 端口已起服务
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const puppeteer = require(process.env.PPTR ||
  '/Users/kanata/.workbuddy/binaries/node/workspace/node_modules/puppeteer-core');

function arg(n, d) {
  const i = process.argv.indexOf('--' + n);
  if (i === -1) return d;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
}
function args(n) {
  const out = [];
  process.argv.forEach((v, i) => {
    if (v === '--' + n && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) out.push(process.argv[i + 1]);
  });
  return out;
}

const TOOL = arg('tool');
const PDF = arg('pdf');
const OUT = arg('out', '/tmp/smoke');
const URL = arg('url', 'http://127.0.0.1:8770/');
const sets = args('set');
const TIMEOUT = Number(arg('timeout', 240)) * 1000;

if (!TOOL || !PDF) {
  console.error('用法: node scripts/smoke_tools.js --tool <mode> --pdf <路径> [--out 目录] [--set k=v ...]');
  process.exit(2);
}

// 每个工具：点哪张卡 + 默认参数（--set 可覆盖）
const TOOLS = {
  unfold:    { card: 'unfold',    p: { un: 'fold' } },
  justify:   { card: 'justify',   p: { p: '12' } },
  pagenum:   { card: 'pagenum',   p: { start: '1', pos: 'center' } },
  a4tob5:    { card: 'a4tob5',    p: { size: 'large', place: 'center', k66: '0' } },
  edgeplace: { card: 'edgeplace', p: { size: 'a4' } },
  editpdf:   { card: 'editpdf',   p: { ops: 'del', del: '3,7,9-12', addAt: '0', blank: '0', count: '2' } },
  fold:      { card: 'fold',      p: {} },
  fold4:     { card: 'fold4',     p: {} },
  booklet:   { card: 'booklet',   p: {} },
};

// 页面内执行：按工具设置参数（辅助函数必须写在页面函数里，Node 作用域的函数拿不到 document）
function setupInPage(tool, opts, docPages) {
  const clickOpt = (sel, attr, val) => {
    const el = document.querySelector(`${sel}[${attr}="${val}"]`);
    if (!el) throw new Error('找不到选项 ' + sel + ' ' + attr + '=' + val);
    el.click();
  };
  const setVal = (sel, v) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error('找不到 ' + sel);
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const setCheck = (sel, on) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error('找不到 ' + sel);
    if (el.checked !== on) el.click();
  };

  if (tool === 'unfold') clickOpt('#unfoldSeg .opt', 'data-un', opts.un);
  if (tool === 'justify') clickOpt('#justifySeg .opt', 'data-p', opts.p);
  if (tool === 'pagenum') {
    setVal('#pnStart', opts.start);
    setVal('#pnEnd', String(opts.end || docPages));
    clickOpt('#pnPosSeg .opt', 'data-pos', opts.pos);
  }
  if (tool === 'a4tob5') {
    clickOpt('#a4tob5Seg .opt', 'data-size', opts.size);
    clickOpt('#a4tob5Place .opt', 'data-place', opts.place);
    setCheck('#a4tob5Scale', opts.k66 === '1');
  }
  if (tool === 'edgeplace') {
    clickOpt('#edgeplaceSeg .opt', 'data-size', opts.size || 'a4');
    if (opts.gutter !== undefined) setVal('#edgeplaceGutter', String(opts.gutter));
  }
  if (tool === 'editpdf') {
    const ops = String(opts.ops).split(',');
    ops.forEach((op) => clickOpt('#editpdfSeg .opt', 'data-op', op));
    if (ops.includes('del')) setVal('#editpdfDelPages', opts.del);
    if (ops.includes('add')) {
      setVal('#editpdfAddPos', opts.addAt);
      if (opts.blank === '1') { setCheck('#editpdfAddBlank', true); setVal('#editpdfAddBlankCount', opts.count); }
    }
  }
  return tool + ' ok';
}

const cfg = TOOLS[TOOL];
if (!cfg) {
  console.error('未知工具: ' + TOOL + '，可选: ' + Object.keys(TOOLS).join(', '));
  process.exit(2);
}

const opts = {};
sets.forEach((kv) => {
  const i = kv.indexOf('=');
  opts[kv.slice(0, i)] = kv.slice(i + 1);
});

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

(async () => {
  const dir = path.join(OUT, TOOL + '_' + (opts.tag || 'run'));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });

  try {
    await page.goto(URL, { waitUntil: 'networkidle0', timeout: 60000 });
    await page.waitForSelector(`.mode[data-mode="${cfg.card}"]`, { timeout: 15000 });
    await page.click(`.mode[data-mode="${cfg.card}"]`);
    await new Promise((r) => setTimeout(r, 150));

    const input = await page.$('#f');
    await input.uploadFile(path.resolve(PDF));
    await new Promise((r) => setTimeout(r, 800));

    const pageCount = await page.evaluate(() => {
      const t = document.getElementById('fname') ? document.getElementById('fname').textContent : '';
      const m = t.match(/(\d+)\s*页/);
      return m ? Number(m[1]) : 1;
    });

    const merged = Object.assign({}, cfg.p, opts);
    await page.evaluate(setupInPage, TOOL, merged, pageCount);
    await new Promise((r) => setTimeout(r, 250));

    const client = await page.target().createCDPSession();
    await client.send('Browser.setDownloadBehavior', {
      behavior: 'allow', downloadPath: dir, eventsEnabled: true,
    }).catch(() => {});

    const t0 = Date.now();
    await page.click('#b');
    await page.waitForFunction(() => {
      const t = (document.getElementById('msg') || {}).textContent || '';
      return /✅|已生成|已修正|已还原|出错|失败|错误/.test(t) && !t.includes('处理中');
    }, { timeout: TIMEOUT }).catch(() => null);
    const msg = await page.evaluate(() => (document.getElementById('msg') || {}).textContent || '');
    const ms = Date.now() - t0;

    const deadline = Date.now() + 60000;
    let files = [];
    while (Date.now() < deadline) {
      files = fs.readdirSync(dir).filter((f) => !f.startsWith('.'));
      if (files.length && !files.some((f) => f.endsWith('.crdownload'))) break;
      await new Promise((r) => setTimeout(r, 400));
    }

    if (!files.length) {
      console.error('✗ 没收到产物。提示：' + msg.replace(/\s+/g, ' ').slice(0, 200));
      process.exitCode = 1;
      return;
    }
    const out = path.join(dir, files[0]);
    console.log(`✓ ${TOOL}${opts.tag ? '(' + opts.tag + ')' : ''}  ${(fs.statSync(out).size / 1048576).toFixed(2)} MB  ${ms}ms`);
    console.log('  提示：' + msg.replace(/\s+/g, ' ').slice(0, 120));
    console.log('  产物：' + out);
    if (errs.length) {
      console.log('  ⚠ 页面报错：' + errs.slice(0, 3).join(' | '));
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error('✗ 异常：' + (e && e.message ? e.message : e));
  process.exit(1);
});
