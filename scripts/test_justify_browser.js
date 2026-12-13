#!/usr/bin/env node
/**
 * 「文字左对齐」工具的浏览器回归测试（puppeteer-core + 本机 Chrome）
 *
 * 为什么需要它：左对齐算法改一次就可能悄悄失效（词距没统一、段落缩进丢了、
 * 大文件超时），用肉眼翻 PDF 看不出来。这个脚本走真实浏览器链路：
 * 选模式 → 上传 → 点生成 → 等提示 → 收下载，最后核产物。
 *
 * 用法：
 *   bash tools/serve.sh &                        # 先起服务（默认 8770）
 *   node scripts/test_justify_browser.js --pdf ~/in.pdf
 *   node scripts/test_justify_browser.js --pdf ~/in.pdf --verify   # 额外核页数一致
 *
 * 参数：
 *   --pdf   <路径>   必填，输入 PDF（建议用一份「自动两端对齐」的样本，才会真触发修正）
 *   --url   <地址>   默认 http://localhost:8770
 *   --out   <目录>   默认 /tmp/justify_dl（每次运行会先清空）
 *   --timeout <秒>   默认 300（大文件慢，别调太小）
 *   --verify         下完用 PyMuPDF 核输出页数 == 输入页数
 *
 * 退出码：0 通过；1 失败（失败会打印原因）
 *
 * 依赖：puppeteer-core（不下载浏览器，用本机 Chrome）。项目不装 node_modules，
 * 用隔离工作区：
 *   NODE_PATH=/Users/kanata/.workbuddy/binaries/node/workspace/node_modules \
 *   node scripts/test_justify_browser.js --pdf ~/in.pdf
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  if (i === -1) return def;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
}
const has = (name) => process.argv.includes('--' + name);

const PDF = arg('pdf');
const URL = arg('url', 'http://localhost:8770');
const OUT = arg('out', '/tmp/justify_dl');
const TIMEOUT = Number(arg('timeout', 300)) * 1000;

if (!PDF || PDF === true) {
  console.error('✗ 缺少 --pdf <输入 PDF 路径>');
  process.exit(1);
}
if (!fs.existsSync(PDF)) {
  console.error('✗ 输入文件不存在：' + PDF);
  process.exit(1);
}

let puppeteer;
try {
  puppeteer = require('puppeteer-core');
} catch (e) {
  console.error('✗ 找不到 puppeteer-core。项目不装 node_modules，用隔离工作区：');
  console.error('  cd /Users/kanata/.workbuddy/binaries/node/workspace && \\');
  console.error('    /Users/kanata/.workbuddy/binaries/node/versions/22.22.2/bin/npm install puppeteer-core');
  console.error('  然后：NODE_PATH=/Users/kanata/.workbuddy/binaries/node/workspace/node_modules \\');
  console.error('        node scripts/test_justify_browser.js --pdf <路径>');
  process.exit(1);
}

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!fs.existsSync(CHROME)) {
  console.error('✗ 找不到 Chrome：' + CHROME + '（可用 CHROME_PATH 指定）');
  process.exit(1);
}

const fail = (msg) => { console.error('✗ ' + msg); process.exitCode = 1; };
const ok = (msg) => console.log('✓ ' + msg);

(async () => {
  // 清空输出目录，确保数到的是本次产物
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });

  try {
    console.log('→ 打开 ' + URL);
    await page.goto(URL, { waitUntil: 'networkidle0', timeout: 60000 });

    // 1. 选「文字左对齐」模式
    await page.waitForSelector('.mode[data-mode="justify"]', { timeout: 15000 });
    await page.click('.mode[data-mode="justify"]');
    const state = await page.evaluate(() => ({
      blockVisible: !document.getElementById('justifyBlock').hidden,
      howVisible: !document.getElementById('justifyHow').hidden,
      btnDisabled: document.getElementById('b').disabled,
    }));
    if (!state.blockVisible) return fail('模式卡点了，但 #justifyBlock 没显示');
    if (state.btnDisabled !== true) return fail('还没上传文件，生成按钮就不该可点');
    ok('模式切换正常（面板显示、生成按钮初始禁用）');

    // 2. 上传
    const input = await page.$('#f');
    await input.uploadFile(path.resolve(PDF));
    await new Promise((r) => setTimeout(r, 800));
    const after = await page.evaluate(() => ({
      fname: (document.getElementById('fname') || {}).textContent || '',
      btnDisabled: document.getElementById('b').disabled,
    }));
    if (!after.fname.trim()) return fail('上传后文件名没显示，#fname 是空的');
    if (after.btnDisabled) return fail('上传后生成按钮仍禁用，refreshBtn 没触发');
    ok('上传正常（文件名已显示、按钮已启用）→ ' + after.fname.trim());

    // 3. 下载落盘
    const client = await page.target().createCDPSession();
    await client.send('Browser.setDownloadBehavior', {
      behavior: 'allow', downloadPath: OUT, eventsEnabled: true,
    }).catch(() => {});
    await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: OUT }).catch(() => {});

    // 4. 点生成，等提示落地
    console.log('→ 生成中（最长 ' + TIMEOUT / 1000 + 's）…');
    const t0 = Date.now();
    await page.click('#b');
    await page.waitForFunction(
      () => {
        const t = (document.getElementById('msg') || {}).textContent || '';
        return t.includes('已修正') || t.includes('未检测') || t.includes('失败') || t.includes('错误');
      },
      { timeout: TIMEOUT }
    ).catch(() => null);
    const msg = await page.evaluate(() => (document.getElementById('msg') || {}).textContent || '');
    console.log('  提示：' + msg.trim().replace(/\s+/g, ' '));
    console.log('  耗时：' + ((Date.now() - t0) / 1000).toFixed(1) + 's');

    if (!msg.trim()) return fail('超时：' + TIMEOUT / 1000 + 's 内没有出现完成提示');
    if (/失败|错误/.test(msg)) return fail('工具报错：' + msg.trim());
    if (!/已修正|未检测/.test(msg)) return fail('完成提示不含「已修正 / 未检测」：' + msg.trim());
    ok('流程走完，提示可判定');

    // 5. 等下载真正写完（.crdownload 消失）
    const deadline = Date.now() + 60000;
    let files = [];
    while (Date.now() < deadline) {
      files = fs.readdirSync(OUT).filter((f) => !f.startsWith('.'));
      if (files.length && !files.some((f) => f.endsWith('.crdownload'))) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    if (!files.length) return fail('没收到下载文件（目录 ' + OUT + ' 是空的）');
    const outPdf = path.join(OUT, files[0]);
    const size = fs.statSync(outPdf).size;
    if (size < 1024) return fail('产物太小（' + size + ' B），不是有效 PDF');
    ok('产物已落盘：' + outPdf + '（' + (size / 1048576).toFixed(2) + ' MB）');

    // 6. 可选：页数一致性
    if (has('verify')) {
      const py = process.env.PYTHON || 'python3';
      const count = (p) =>
        Number(execFileSync(py, ['-c',
          'import sys,pymupdf;print(pymupdf.open(sys.argv[1]).page_count)', p],
          { encoding: 'utf8' }).trim());
      try {
        const a = count(path.resolve(PDF));
        const b = count(outPdf);
        if (a !== b) return fail('页数不一致：输入 ' + a + ' 页 → 输出 ' + b + ' 页');
        ok('页数一致：' + a + ' 页');
      } catch (e) {
        console.warn('⚠ 页数核验跳过（需要 PyMuPDF）：' + e.message.split('\n')[0]);
      }
    }

    if (errs.length) {
      console.log('⚠ 页面报错 ' + errs.length + ' 条（前 5 条）：');
      errs.slice(0, 5).forEach((e) => console.log('   ' + e));
      fail('浏览器控制台有 JS 报错，左对齐这种静默失败常伴随异常');
    } else {
      ok('页面无 JS 报错');
    }

    // 提示词距是否统一，交给算法脚本深查
    console.log('\n下一步（可选，核词距是否真的统一）：');
    console.log('  python3 scripts/pdf_align_analyze.py "' + outPdf + '"');
  } finally {
    await browser.close();
  }

  if (process.exitCode) console.error('\n结果：失败');
  else console.log('\n结果：通过');
})().catch((e) => {
  console.error('✗ 异常：' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
