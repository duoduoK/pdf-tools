
// 仅鸿蒙系统的微信/QQ 内置浏览器无法保存文件；安卓/苹果(含微信内)保持原样可下载
var ua = navigator.userAgent.toLowerCase();
var inWeChat = /micromessenger/.test(ua);
var inQQ = /qq\//.test(ua);
var isHarmonyOS = /harmonyos|openharmony/.test(ua);
if (isHarmonyOS && (inWeChat || inQQ)){
  var bel = document.getElementById('banner');
  bel.className = 'banner show';
  bel.innerHTML = '⚠️ 当前为 <b>鸿蒙系统</b> 的微信 / QQ 内置浏览器，无法直接保存生成的 PDF。<br>'
    + '请点右上角「···」→ 选择「<b>在浏览器打开</b>」（华为浏览器或 Chrome），在新页面里重新打开本工具再生成即可下载。<br>'
    + '<button type="button" id="copyLink" style="margin-top:10px;background:#fff;border:1px solid #ffbf66;color:#8a5a00;border-radius:8px;padding:7px 12px;font-size:12.5px;cursor:pointer">复制本页链接</button>';
  var copyBtn = document.getElementById('copyLink');
  if (copyBtn) copyBtn.onclick = function(){
    var link = location.href;
    if (navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(link).then(
        function(){ copyBtn.textContent = '已复制 ✓ 去华为浏览器粘贴打开'; },
        function(){ prompt('复制下面的链接，到华为浏览器打开：', link); }
      );
    } else { prompt('复制下面的链接，到华为浏览器打开：', link); }
  };
}

if (typeof PDFLib === 'undefined'){
  document.getElementById('b').disabled = true;
  document.getElementById('msg').textContent = '拼版库未能加载，请刷新页面，或改用系统浏览器（华为浏览器 / Chrome）打开本页。';
}

const { PDFDocument, rgb, PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream } = PDFLib;
let current = 'fold';
let fileObj = null;
let sizeVal = 'A4';
let orient = 'portrait';
let coverFile = null, backFile = null;

const modesEl = document.getElementById('modes');
const dropEl  = document.getElementById('drop');
const fileEl  = document.getElementById('f');
const nameEl  = document.getElementById('fname');
const btnEl   = document.getElementById('b');
const msgEl   = document.getElementById('msg');
const activeToolEl = document.getElementById('activeTool');
const stepperEl    = document.getElementById('stepper');
let genState = 'idle';
const TOOL_META = {
  fold:    {ic:'📄', name:'一张一折', d:'每 4 页一个独立小节，各自对折。', intro:'一张一折：每 4 页裁成一个独立小节，各自单独对折，适合把长文档拆成多本小册子分别装订。'},
  fold4:   {ic:'📑', name:'四张一折', d:'4 张纸一起对折成 16 页大节。', intro:'四张一折：4 张纸叠在一起对折，组成 16 页的一个大节，折痕更厚、翻页更挺。'},
  fold6:   {ic:'📒', name:'六张一折', d:'6 张纸一起对折成 24 页大节。', intro:'六张一折：6 张纸叠在一起对折，组成 24 页的一个大节，比四张一折折痕更厚、整本更紧凑，适合页数较多时一次折一大本。'},
  booklet: {ic:'📚', name:'整体对折', d:'所有纸张嵌套，沿中缝订成整本。', intro:'整体对折：所有纸张按页码嵌套后沿中缝对折，钉在一起就是一整本小册子。'},
  cover:   {ic:'📔', name:'书皮', d:'上传封面/封底，自动出 PDF（含书脊）。', intro:'书皮：上传封面、封底图片，自动拼成含书脊的成品书皮 PDF，可直接送印。'},
  extract: {ic:'✂️', name:'提取', d:'按页码取单页，或导出首尾两页。', intro:'提取：按页码挑出单页，或一键导出 PDF 的首页 / 尾页。'},
  a4tob5:  {ic:'🗐', name:'A4 切小', d:'把内容按内页尺寸放进 A4 打印。', intro:'A4 切小：把小尺寸内页（如 B5）按比例放到 A4 纸上排版，方便用 A4 打印机输出后裁切。'},
  edgeplace: {ic:'📐', name:'靠边放放', d:'非标准比例内页，最大化靠边放进 A4 / 大B5。', intro:'靠边放放：把比例非标准（如比 A5 更窄）的 PDF 每页按原比例最大化放进 A4 或大B5 纸张，靠边摆放（奇数页靠右、偶数页靠左，垂直居中），左册装订不影响阅读。可叠加护眼色。'},
  editpdf: {ic:'🧩', name:'增删PDF', d:'批量增、删、替换页面。', intro:'增删 PDF：批量给 PDF 增加、删除或替换指定页面，整理成新文件。'},
  pagenum:  {ic:'🔢', name:'标记页码', d:'给指定页码范围加页码（底部居中 / 页角）。', intro:'标记页码：给 PDF 指定页码范围（如 3～109）的每一页底部加上页码，从开始页起以 1 自增（第 3 页显示 1）。底部居中：页码水平居中、距底边 1cm；页角：按原 PDF 页码奇偶，奇数页右下、偶数页左下，距底边 1cm、距外侧边 1cm。默认字体 Arial（以 Helvetica 替代，字形一致）、黑色，居中 8pt / 页角 9pt。'},
  eyecare: {ic:'🌿', name:'假装护眼', d:'把页面白底换成柔和的护眼纸色（米白道林/教材色/浅米道林/自选），久看不刺眼。', intro:'假装护眼：把每页底色叠成柔和纸色（米白道林 / 教材常用 / 浅米道林 / 自选），白底不再刺眼，文字图片不变。'},
  unfold:  {ic:'↩️', name:'折页复原', d:'把折好的拼版 PDF 还原成单页顺序，或把左右并排的双页切成单页。', intro:'折页复原：把「一张一折」「四张一折」「整体对折」拼版后的 PDF 反向拆开，还原成原始单页顺序；若文件是「左右并排」（每页左半是前一页、右半是后一页，如对开扫描件），选这一项即可按中线切成单页。导出普通的 1 页 1 张 PDF。'},
  justify: {ic:'📏', name:'文字左对齐', d:'两端对齐改左对齐，词距统一，保留首行缩进。', intro:'文字左对齐：把每行被拉大的空格间距统一成一个值，行末自然不再齐平（左对齐）。段落首行缩进、章节首字下沉、原字体全部保留。适合 calibre 转出的可编辑文本版电子书；扫描图片版不支持。'}
};
function setActiveTool(mode){
  const m = TOOL_META[mode]; if (!m || !activeToolEl) return;
  activeToolEl.querySelector('.at-ic').textContent = m.ic;
  activeToolEl.querySelector('.at-name').textContent = m.name;
  activeToolEl.querySelector('.at-desc').textContent = m.d;
}
function setStep(el, state){
  if (!el) return;
  el.classList.remove('todo','active','done','busy');
  el.classList.add(state);
}
function updateStepper(){
  if (!stepperEl) return;
  const upDone = (current === 'cover') ? !!(coverFile || backFile) : !!fileObj;
  const steps = stepperEl.querySelectorAll('.step');
  if (steps.length < 4) return;
  setStep(steps[0], 'done');
  setStep(steps[1], upDone ? 'done' : 'active');
  setStep(steps[2], upDone ? 'done' : 'todo');
  if (genState === 'busy')      setStep(steps[3], 'busy');
  else if (genState === 'done') setStep(steps[3], 'done');
  else                          setStep(steps[3], upDone ? 'active' : 'todo');
}
function alignSteps(){
  if (!stepperEl) return;
  const steps = stepperEl.querySelectorAll('.step');
  if (steps.length < 4) return;
  const railRect = stepperEl.getBoundingClientRect();
  const centerOf = el => { if (!el) return null; const r = el.getBoundingClientRect(); return (r.top + r.height/2) - railRect.top; };
  const m = document.getElementById('modes');
  const blk = [pdfBlock, coverBlock, a4tob5Block, edgeplaceBlock, extractBlock, editpdfBlock, eyecareBlock, unfoldBlock, pagenumBlock, justifyBlock].find(b => b && !b.hidden) || pdfBlock;
  const labels = blk ? blk.querySelectorAll('.label') : [];
  const tops = [
    centerOf(m),
    centerOf(labels[0] || blk),
    centerOf(labels[1] || labels[0] || blk),
    centerOf(btnEl)
  ];
  steps.forEach((st, i) => { const t = tops[i]; if (t != null) st.style.top = t + 'px'; });
}
function afterGen(){
  genState = 'done'; updateStepper();
  // 内存护栏：超大文件的解析结果长期常驻会吃掉手机端大量内存，生成完就放掉
  if (typeof dropSrcCache === 'function' && fileObj && fileObj.size > 80*1024*1024) dropSrcCache();
  setTimeout(() => { if (genState === 'done'){ genState = 'idle'; updateStepper(); } }, 5000);
}
setActiveTool(current); updateStepper();
requestAnimationFrame(alignSteps);
// 处理期间跳过重排：手机上 await 让出主线程时，地址栏收起会连续触发 resize，
// 反复 getBoundingClientRect + 写 style.top 会造成可见的布局抖动（闪屏）。
window.addEventListener('resize', () => { if (genState !== 'busy') alignSteps(); });
setTimeout(alignSteps, 120);

const sizeSel    = document.getElementById('sizeSel');
const orientSeg  = document.getElementById('orientSeg');
const dropCover  = document.getElementById('dropCover');
const dropBack   = document.getElementById('dropBack');
const coverFEl    = document.getElementById('coverFile');
const backFEl     = document.getElementById('backFile');
const coverNEl    = document.getElementById('coverName');
const backNEl     = document.getElementById('backName');
const coverClearEl = document.getElementById('coverClear');
const backClearEl  = document.getElementById('backClear');
const spineEl    = document.getElementById('spine');
const spineTxtEl = document.getElementById('spineText');
const spineSnEl  = document.getElementById('spineSn');
// 书脊颜色：直接用原生取色框自定义（颜色 = 纯色；勾选“用渐变”后 颜色→结束色 做上下渐变）。
const spineFromEl = document.getElementById('spineFrom');
const spineToEl   = document.getElementById('spineTo');
const spineToWrap = document.getElementById('spineToWrap');
const spineGradChk= document.getElementById('spineGrad');

let spineFill = { type:'solid', color: spineFromEl.value };
function updateSpineFill(){
  spineFill = spineGradChk.checked
    ? { type:'gradient', from: spineFromEl.value, to: spineToEl.value }
    : { type:'solid', color: spineFromEl.value };
}
spineFromEl.addEventListener('input', updateSpineFill);
spineToEl.addEventListener('input', function(){ if (spineGradChk.checked) updateSpineFill(); });
spineGradChk.addEventListener('change', function(){
  spineToWrap.style.display = spineGradChk.checked ? 'flex' : 'none';
  updateSpineFill();
});
spineToWrap.style.display = spineGradChk.checked ? 'flex' : 'none';
updateSpineFill();
const paperEl    = document.getElementById('paper');
const paperHint  = document.getElementById('paperHint');
const coverScaleEl = document.getElementById('coverScale');
const pdfBlock   = document.getElementById('pdfBlock');
const coverBlock = document.getElementById('coverBlock');
const pdfHow     = document.getElementById('pdfHow');
const coverHow   = document.getElementById('coverHow');
const extractBlock = document.getElementById('extractBlock');
const pageRangesEl  = document.getElementById('pageRanges');
const extractOutSeg = document.getElementById('extractOutSeg');
const extractHow   = document.getElementById('extractHow');
const uploadPagesEl = document.getElementById('uploadPages');
const a4tob5Block  = document.getElementById('a4tob5Block');
const a4tob5How    = document.getElementById('a4tob5How');
const a4tob5Seg    = document.getElementById('a4tob5Seg');
const edgeplaceBlock = document.getElementById('edgeplaceBlock');
const edgeplaceSeg   = document.getElementById('edgeplaceSeg');
const edgeplaceGutterEl = document.getElementById('edgeplaceGutter');
const a4tob5PlaceEl = document.getElementById('a4tob5Place');
const a4tob5ScaleEl = document.getElementById('a4tob5Scale');
// 增删 PDF
const editpdfBlock    = document.getElementById('editpdfBlock');
const editpdfSeg      = document.getElementById('editpdfSeg');
const editpdfCountEl  = document.getElementById('editpdfCount');
const editpdfAddEl    = document.getElementById('editpdfAdd');
const editpdfDelEl    = document.getElementById('editpdfDel');
const editpdfRepEl    = document.getElementById('editpdfRep');
const editpdfAddPos   = document.getElementById('editpdfAddPos');
const editpdfAddFile  = document.getElementById('editpdfAddFile');
const editpdfAddName  = document.getElementById('editpdfAddName');
const dropAddEl       = document.getElementById('dropAdd');
// 假装护眼（独立改色工具 + 其他工具可勾选“叠加护眼色”）
const eyecareBlock    = document.getElementById('eyecareBlock');
const ecColorPick     = document.getElementById('ecColorPick');
const ecOverlayOpt    = document.getElementById('ecOverlayOpt');
const ecOverlayChk    = document.getElementById('ecOverlayChk');
const eyecareColorEl  = document.getElementById('eyecareColor');
const eyecareHexEl    = document.getElementById('eyecareHex');
const eyecarePresets  = document.getElementById('eyecarePresets');
const eyecareCustomChip = document.getElementById('eyecareCustomChip');
// 护眼底色预设（hex 小写 → 名称）
const EC_PRESETS = { 'f9f3e5':'米白道林', 'f7eed6':'教材常用', 'f7f2e8':'浅米道林', 'f5f2eb':'更浅道林' };
// 叠加护眼色：其他工具勾选后才在输出上叠印；默认不勾。
function updateEcColorVis(){
  const solo = (current === 'eyecare');
  const overlayOn = !!(ecOverlayChk && ecOverlayChk.checked);
  if (ecColorPick) ecColorPick.hidden = !(solo || overlayOn);
}
if (ecOverlayChk) ecOverlayChk.addEventListener('change', updateEcColorVis);
// 折页复原
const unfoldBlock     = document.getElementById('unfoldBlock');
const unfoldSeg       = document.getElementById('unfoldSeg');
// 标记页码
const pagenumBlock    = document.getElementById('pagenumBlock');
const pnStartEl       = document.getElementById('pnStart');
const pnEndEl         = document.getElementById('pnEnd');
const pnPosSeg        = document.getElementById('pnPosSeg');
const pnPosIntroEl    = document.getElementById('pnPosIntro');
// 文字左对齐
const justifyBlock    = document.getElementById('justifyBlock');
const justifySeg      = document.getElementById('justifySeg');
const justifyIntroEl  = document.getElementById('justifyIntro');
const justifyHow      = document.getElementById('justifyHow');
// 增加：空白 PDF 相关
const editpdfAddBlank      = document.getElementById('editpdfAddBlank');
const editpdfAddBlankWrap  = document.getElementById('editpdfAddBlankWrap');
const editpdfAddBlankCount = document.getElementById('editpdfAddBlankCount');
const editpdfAddFileWrap   = document.getElementById('editpdfAddFileWrap');
const editpdfAddBlankNote  = document.getElementById('editpdfAddBlankNote');
const editpdfAddBlankSize  = document.getElementById('editpdfAddBlankSize');
const editpdfDelPages = document.getElementById('editpdfDelPages');
const editpdfRepPages = document.getElementById('editpdfRepPages');
const editpdfRepFile  = document.getElementById('editpdfRepFile');
const editpdfRepName  = document.getElementById('editpdfRepName');
const dropRepEl       = document.getElementById('dropRep');
const editpdfOps = new Set();
let editpdfAddFileObj = null;
let editpdfRepFileObj = null;
let extractOut = 'merged';
let pnPos = 'center';
let justifyPct = 12;
let a4tob5Size = 'small';
let edgeplaceSize = 'a4';
let edgeplaceGutterMm = 0;           // 装订边留白（mm）：默认 0 = 铺满底页（内容最大）
let a4tob5PlaceMode = 'edge';
let a4tob5ScaleK66 = false;
let filePages = 0;

// 假装护眼：底色选择（预设色卡 + 自选）
function setEyecareActive(hex){
  if (!eyecarePresets) return;
  const key = hex.toLowerCase().replace('#','');
  const isPreset = !!EC_PRESETS[key];
  eyecarePresets.querySelectorAll('.ecchip').forEach(c => {
    const match = c.dataset.hex && c.dataset.hex.toLowerCase().replace('#','') === key;
    c.classList.toggle('on', !!match);
  });
  if (!isPreset && eyecareCustomChip) eyecareCustomChip.classList.add('on');
}
function updateEyecareHex(){
  if (!eyecareHexEl || !eyecareColorEl) return;
  const v = eyecareColorEl.value.toLowerCase().replace('#','');
  const r = parseInt(v.slice(0,2),16), g = parseInt(v.slice(2,4),16), b = parseInt(v.slice(4,6),16);
  const name = EC_PRESETS[v] || '自选';
  eyecareHexEl.textContent = name + ' #' + v.toUpperCase() + ' · RGB(' + r + ',' + g + ',' + b + ')';
  setEyecareActive(v);
}
// 点预设色卡 → 写入取色框并刷新；点「自选」色块 → 直接调起系统取色器
// 点预设色卡 → 写入取色框并刷新；自选色卡内的取色框(input)由浏览器原生调起，整块不再拦截点击
if (eyecarePresets) eyecarePresets.querySelectorAll('.ecchip').forEach(c => {
  if (c.id === 'eyecareCustomChip') return;
  c.addEventListener('click', () => {
    if (eyecareColorEl) eyecareColorEl.value = c.dataset.hex;
    updateEyecareHex();
  });
});
// 自选：点小色块(input)→浏览器原生调起取色器改色；点外框/“自选”文字→仅整体高亮（选中当前已调好的自选色，便于多本书复用，无需每次重开取色器）
if (eyecareCustomChip) eyecareCustomChip.addEventListener('click', (e) => {
  if (e.target === eyecareColorEl) return;
  setEyecareActive('__custom__');
});
if (eyecareColorEl) eyecareColorEl.addEventListener('input', updateEyecareHex);

// 折页复原：折法选择
let unfoldMode = 'fold';
if (unfoldSeg) unfoldSeg.querySelectorAll('.opt').forEach(o => {
  o.onclick = () => {
    unfoldSeg.querySelectorAll('.opt').forEach(x => x.classList.remove('on'));
    o.classList.add('on');
    unfoldMode = o.dataset.un;
  };
});

// 类别大框下的简介面板：选中工具后在该类别区域展示简介
document.querySelectorAll('.mode-group').forEach(g => {
  const d = document.createElement('div');
  d.className = 'mode-intro'; d.hidden = true;
  g.appendChild(d); g._intro = d;
});
function showIntro(mode){
  const sel = modesEl.querySelector('.mode[data-mode="'+mode+'"]');
  const grp = sel ? sel.closest('.mode-group') : null;
  document.querySelectorAll('.mode-group').forEach(g => { g._intro.hidden = true; });
  const m = TOOL_META[mode];
  if (grp && grp._intro && m){ grp._intro.textContent = m.intro || m.d; grp._intro.hidden = false; }
}
showIntro(current);
// 模式卡片切换（按钮文案始终为“生成新 PDF”）
modesEl.querySelectorAll('.mode').forEach(el => {
  el.onclick = () => {
    modesEl.querySelectorAll('.mode').forEach(m => m.classList.remove('on'));
    el.classList.add('on');
    current = el.dataset.mode;
    showMode(current);
  };
});
// 假装护眼：独立工具（选该模式 = 仅改底色）；其他工具勾选“叠加护眼色”后才在输出上叠印。

function showMode(mode){
  const isCover = (mode === 'cover');
  const isExtract = (mode === 'extract');
  const isA4tob5 = (mode === 'a4tob5');
  const isEdgeplace = (mode === 'edgeplace');
  const isEditpdf = (mode === 'editpdf');
  const isUnfold = (mode === 'unfold');
  const isPagenum = (mode === 'pagenum');
  const isEyecare = (mode === 'eyecare');
  const isJustify = (mode === 'justify');
  pdfBlock.hidden    = isCover;
  coverBlock.hidden  = !isCover;
  a4tob5Block.hidden  = !isA4tob5;
  edgeplaceBlock.hidden = !isEdgeplace;
  extractBlock.hidden = !isExtract;
  editpdfBlock.hidden = !isEditpdf;
  eyecareBlock.hidden = !isEyecare;                       // 独立护眼工具的说明
  unfoldBlock.hidden  = !isUnfold;
  pagenumBlock.hidden = !isPagenum;
  justifyBlock.hidden = !isJustify;
  if (isPagenum) updatePnPosIntro();
  if (isJustify){
    updateJustifyIntro();
    if (fileObj && justifyCheckFile !== fileObj) checkJustifyText(fileObj);
    else if (!fileObj){ justifyTextOk = false; }
  }
  // “叠加护眼色”勾选框：仅在拼版折书 / 页面工具下出现（书皮与护眼独立工具不出现）
  if (ecOverlayOpt) ecOverlayOpt.hidden = isEyecare || !EC_STACKABLE.has(mode);
  updateEcColorVis();                                      // 色卡：护眼独立模式始终显示；其他工具勾选叠加后才显示
  pdfHow.hidden      = !(mode === 'fold' || mode === 'booklet' || mode === 'fold4' || mode === 'fold6');
  const splitWrapEl = document.getElementById('splitWrap');
  // FIX(2026-12-14): #splitWrap 上是内联 display:flex，hidden 属性（display:none）优先级更低，
  // 所以以前只有 cover（整块 pdfBlock 被 hidden）时才看不见它 —— 其余非拼版模式下
  // 「跨页版自动拆分」一直显示着，而那个勾选只对拼版生效，属于误导。
  if (splitWrapEl){
    splitWrapEl.hidden = pdfHow.hidden;
    splitWrapEl.style.display = pdfHow.hidden ? 'none' : 'flex';
  }
  coverHow.hidden    = !isCover;
  extractHow.hidden  = !isExtract;
  a4tob5How.hidden   = !isA4tob5;
  if (justifyHow) justifyHow.hidden = !isJustify;
  if (!isCover && fileObj && uploadPagesEl) uploadPagesEl.textContent = (filePages > 0 ? '共 ' + filePages + ' 页' : '');
  if (isCover){ syncCoverPaper(); checkPaper(); }
  refreshBtn();
  setActiveTool(mode);
  showIntro(mode);
  updateStepper();
  requestAnimationFrame(alignSteps);
}
function refreshBtn(){
  if (current === 'cover') btnEl.disabled = !(coverFile || backFile);
  // 文字左对齐：非可编辑文本 PDF 时禁止提交（上传后即校验）
  else if (current === 'justify') btnEl.disabled = !fileObj || !justifyTextOk;
  else btnEl.disabled = !fileObj;
}

// 上传交互
dropEl.onclick = () => fileEl.click();
fileEl.onchange = () => pick(fileEl.files[0]);
['dragover','dragenter'].forEach(ev => dropEl.addEventListener(ev, e => { e.preventDefault(); dropEl.classList.add('hot'); }));
['dragleave','drop'].forEach(ev => dropEl.addEventListener(ev, e => { e.preventDefault(); dropEl.classList.remove('hot'); }));
dropEl.addEventListener('drop', e => pick(e.dataTransfer.files[0]));

function pick(f){
  if (!f) return;
  if (f.type && f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) {
    msgEl.textContent = '请选择 PDF 文件'; return;
  }
  if (fileObj && fileObj !== f) dropSrcCache();     // 换文件时释放上一份缓存，避免内存堆积
  fileObj = f;
  const mb = f.size/1024/1024;
  updateStepper();
  nameEl.textContent = '已选择：' + f.name + '（' + mb.toFixed(2) + ' MB）';
  btnEl.disabled = false;
  msgEl.textContent = '';
  const coarse = window.matchMedia && window.matchMedia('(pointer:coarse)').matches;
  if (mb > 150){
    msgEl.textContent = (coarse
      ? '⚠️ 文件约 ' + mb.toFixed(0) + ' MB 较大，手机浏览器可能因内存不足失败。建议：用电脑打开本页处理，或在桌面浏览器打开离线包 booklet_offline.zip。'
      : '⚠️ 文件约 ' + mb.toFixed(0) + ' MB 较大，生成时页面会卡住数十秒～几分钟，请勿关闭页面。') + ' 仍可直接点「生成新 PDF」。';
  }
  if (current !== 'cover'){
    if (mb > 150){ filePages = 0; if (uploadPagesEl) uploadPagesEl.textContent = ''; }
    else showPageCount(f);
  }
  if (current === 'editpdf'){
    if (mb > 150){ editpdfCountEl.textContent = '当前原文件较大（' + mb.toFixed(0) + ' MB），将在生成时加载'; syncAddBlank(); }
    else {
      loadPdf(f).then(s => { editpdfCountEl.textContent = '当前原文件共 ' + s.getPageCount() + ' 页（下方所有页码请按此范围填写）'; }).catch(()=>{});
      syncAddBlank();
    }
  }
  // 文字左对齐：上传后立即校验是否为可编辑文本 PDF（提交前就提示）
  if (current === 'justify') checkJustifyText(f);
}
// 提取模式：读取并显示 PDF 总页数
const PDF_HEAD = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-

async function readPdfBytes(file){ return new Uint8Array(await file.arrayBuffer()); }

function findPdfHeader(bytes){
  if (bytes.length < 5) return -1;
  if (bytes[0] === PDF_HEAD[0] && bytes[1] === PDF_HEAD[1] && bytes[2] === PDF_HEAD[2] && bytes[3] === PDF_HEAD[3] && bytes[4] === PDF_HEAD[4]) return 0;
  const lim = Math.min(bytes.length - 5, 8192);
  for (let i = 1; i <= lim; i++){
    if (bytes[i] === PDF_HEAD[0] && bytes[i+1] === PDF_HEAD[1] && bytes[i+2] === PDF_HEAD[2] && bytes[i+3] === PDF_HEAD[3] && bytes[i+4] === PDF_HEAD[4]) return i;
  }
  return -1;
}

async function loadPdfBytes(bytes){
  const idx = findPdfHeader(bytes);
  if (idx === -1){
    throw new Error('无法识别为有效的 PDF 文件（文件头缺失）。可能是文件未从 iCloud / 微信完整下载、已损坏，或被重命名。请重新保存或传输后再试。');
  }
  const data = idx === 0 ? bytes : bytes.slice(idx);
  return await PDFDocument.load(data, { ignoreEncryption: true });
}

// —— 源 PDF 解析缓存（2026-10-19 性能）——
// 旧流程里同一个文件要被完整解析两遍：选完文件后 showPageCount() 解析一遍算页数，
// 点「生成新 PDF」时 loadPdf() 再解析一遍。实测 20MB 文件单次 PDFDocument.load ≈ 55ms，
// 上百 MB 的文件会到数百毫秒——等于每次生成都白付一倍的解析时间。
// 这里按 File 对象缓存已解析文档，第二次直接复用。
// 注意：「假装护眼」会就地改写源文档（applyEyecareToDoc(src)），
//       该模式必须拿未改动的副本，故调用时传 fresh=true。
var _srcCache = { file: null, doc: null };
function dropSrcCache(){ _srcCache.file = null; _srcCache.doc = null; }
async function loadPdf(file, fresh){
  if (!fresh && _srcCache.file === file && _srcCache.doc) return _srcCache.doc;
  var doc = await loadPdfBytes(await readPdfBytes(file));
  _srcCache.file = file; _srcCache.doc = doc;
  return doc;
}

async function showPageCount(f){
  try {
    const s = await loadPdf(f);
    filePages = s.getPageCount();
    if (uploadPagesEl) uploadPagesEl.textContent = '共 ' + filePages + ' 页';
  } catch (e) { filePages = 0; if (uploadPagesEl) uploadPagesEl.textContent = ''; }
}

// —— 文字左对齐：可编辑文本 PDF 校验 ——
// 扫描图片版的内容流只有图像 XObject（Do），没有 BT...ET 文本块；
// 文本版（含 calibre 逐字符定位）一定有 BT 与 Tj/TJ 操作符。抽样若干页即可判定。
var justifyTextOk = false;          // 当前文件是否为可编辑文本 PDF
var justifyCheckFile = null;        // 校验对应的文件，避免竞态
async function checkJustifyText(f){
  justifyCheckFile = f;
  justifyTextOk = false;
  if (!f) { refreshBtn(); return; }
  try {
    const doc = await loadPdf(f);   // 复用上传时缓存的解析结果，不额外解析
    if (justifyCheckFile !== f) return;
    const N = doc.getPageCount();
    // 抽样最多 8 页：分散取，含首尾
    const idxs = [];
    const step = Math.max(1, Math.floor(N / 8));
    for (let i = 0; i < N && idxs.length < 8; i += step) idxs.push(i);
    if (N > 0 && idxs[idxs.length - 1] !== N - 1) idxs.push(N - 1);
    let hasText = false;
    for (const pno of idxs){
      const c = doc.getPage(pno).node.get(PDFName.of('Contents'));
      if (!c) continue;
      const refs = (c instanceof PDFArray) ? c.asArray() : [c];
      for (const r of refs){
        try {
          const st = doc.context.lookup(r);
          if (!st) continue;
          const bytes = PDFLib.decodePDFRawStream(st).decode();
          let s = '';
          for (let j = 0; j < bytes.length; j++) s += String.fromCharCode(bytes[j]);
          if (/\bBT\b/.test(s) && (/\bTJ\b/.test(s) || /\bTj\b/.test(s))){ hasText = true; break; }
        } catch(e){}
      }
      if (hasText) break;
    }
    justifyTextOk = hasText;
  } catch(e){ justifyTextOk = false; }
  if (justifyCheckFile !== f) return;
  if (current === 'justify'){
    msgEl.textContent = justifyTextOk
      ? '✅ 已识别为可编辑文本 PDF，可以生成。'
      : '只有可编辑文本 PDF 支持调整。';
  }
  refreshBtn();
}

// 书皮：尺寸 / 方向 / 封面上传
sizeSel.onchange = () => { sizeVal = sizeSel.value; checkPaper(); };
orientSeg.querySelectorAll('.opt').forEach(o => {
  o.onclick = () => {
    orientSeg.querySelectorAll('.opt').forEach(x => x.classList.remove('on'));
    o.classList.add('on');
    orient = o.dataset.orient;
    checkPaper();
  };
});
paperEl.onchange = checkPaper;
spineEl.addEventListener('input', checkPaper);
if (coverScaleEl) coverScaleEl.addEventListener('change', checkPaper);
extractOutSeg.querySelectorAll('.opt').forEach(o => {
  o.onclick = () => {
    extractOutSeg.querySelectorAll('.opt').forEach(x => x.classList.remove('on'));
    o.classList.add('on');
    extractOut = o.dataset.out;
  };
});
pnPosSeg.querySelectorAll('.opt').forEach(o => {
  o.onclick = () => {
    pnPosSeg.querySelectorAll('.opt').forEach(x => x.classList.remove('on'));
    o.classList.add('on');
    pnPos = o.dataset.pos;
    updatePnPosIntro();
  };
});
function updatePnPosIntro(){
  if (!pnPosIntroEl) return;
  pnPosIntroEl.innerHTML = (pnPos === 'corner')
    ? '奇数页右下、偶数页左下，距底边 1cm、距外侧边 1cm<br>奇偶判定以源文件原始页码为准，非新增标记页码。'
    : '页码水平居中，距底边 1cm';
}
// 文字左对齐：词距档位
if (justifySeg) justifySeg.querySelectorAll('.opt').forEach(o => {
  o.onclick = () => {
    justifySeg.querySelectorAll('.opt').forEach(x => x.classList.remove('on'));
    o.classList.add('on');
    justifyPct = parseInt(o.dataset.p, 10);
    updateJustifyIntro();
  };
});
function updateJustifyIntro(){
  if (!justifyIntroEl) return;
  const labels = {
    5:  '紧凑：词距取全书分布的 p5（最接近自然空格宽度），行末留白最多。',
    8:  '略松：p8，比自然宽度稍宽，行末留白略少。',
    12: '标准：词距取全书分布的 p12，比 p5 略宽，肉眼可辨但不拥挤。',
    20: '宽松：p20，词距最松，阅读更舒展，仍不会顶出页边。'
  };
  justifyIntroEl.textContent = labels[justifyPct] || labels[12];
}
a4tob5Seg.querySelectorAll('.opt').forEach(o => {
  o.onclick = () => {
    a4tob5Seg.querySelectorAll('.opt').forEach(x => x.classList.remove('on'));
    o.classList.add('on');
    a4tob5Size = o.dataset.size;
  };
});
edgeplaceSeg.querySelectorAll('.opt').forEach(o => {
  o.onclick = () => {
    edgeplaceSeg.querySelectorAll('.opt').forEach(x => x.classList.remove('on'));
    o.classList.add('on');
    edgeplaceSize = o.dataset.size;
  };
});
if (edgeplaceGutterEl){
  const syncGutter = () => {
    const v = parseFloat(edgeplaceGutterEl.value);
    edgeplaceGutterMm = Number.isFinite(v) && v >= 0 ? v : 0;
  };
  edgeplaceGutterEl.addEventListener('input', syncGutter);
  edgeplaceGutterEl.addEventListener('change', syncGutter);
}
a4tob5PlaceEl.querySelectorAll('.opt').forEach(o => {
  o.onclick = () => {
    a4tob5PlaceEl.querySelectorAll('.opt').forEach(x => x.classList.remove('on'));
    o.classList.add('on');
    a4tob5PlaceMode = o.dataset.place;
  };
});
if (a4tob5ScaleEl) a4tob5ScaleEl.addEventListener('change', () => { a4tob5ScaleK66 = a4tob5ScaleEl.checked; });
// 增删 PDF：处理方式多选 + 动态显隐对应输入区 + 上传区
editpdfSeg.querySelectorAll('.opt').forEach(o => {
  o.onclick = () => {
    if (o.classList.contains('on')){ o.classList.remove('on'); editpdfOps.delete(o.dataset.op); }
    else { o.classList.add('on'); editpdfOps.add(o.dataset.op); }
    editpdfAddEl.hidden = !editpdfOps.has('add');
    editpdfDelEl.hidden = !editpdfOps.has('del');
    editpdfRepEl.hidden = !editpdfOps.has('rep');
    if (editpdfOps.has('add')) syncAddBlank();
  };
});
function bindEditPdfDrop(drop, input, nameEl, setObj){
  drop.onclick = () => input.click();
  input.onchange = () => { const f = input.files[0]; if (f){ setObj(f); nameEl.textContent = '已选择：' + f.name; } };
  ['dragover','dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('hot'); }));
  ['dragleave','drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('hot'); }));
  drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f){ setObj(f); nameEl.textContent = '已选择：' + f.name; } });
}
bindEditPdfDrop(dropAddEl, editpdfAddFile, editpdfAddName, f => editpdfAddFileObj = f);
bindEditPdfDrop(dropRepEl, editpdfRepFile, editpdfRepName, f => editpdfRepFileObj = f);

// 「增加」二选一：上传 PDF ↔ 插入空白页。勾选空白时隐藏上传区、显示页数输入。
async function syncAddBlank(){
  const blank = !!(editpdfAddBlank && editpdfAddBlank.checked);
  editpdfAddFileWrap.hidden = blank;
  editpdfAddBlankWrap.style.display = blank ? 'flex' : 'none';
  editpdfAddBlankNote.hidden = !blank;
  if (blank && fileObj && editpdfAddBlankSize){
    try {
      const s = await loadPdf(fileObj);
      const cb = visibleBoxOf(s.getPage(0));
      const mm = v => Math.round((v / 2.834645669) * 10) / 10;
      editpdfAddBlankSize.textContent = mm(cb.width) + ' × ' + mm(cb.height) + ' mm（原文件第 1 页）';
    } catch(e){ editpdfAddBlankSize.textContent = '与原文件第 1 页一致'; }
  }
}
if (editpdfAddBlank) editpdfAddBlank.addEventListener('change', syncAddBlank);

// 书皮输出是“自动”的：封面+封底都传 → 拆两张（按 A4 打印，默认纸张切到 A4）；
// 只传一个 → 单张（默认“实际尺寸”）。这里只在两个都传且还是“实际尺寸”时帮用户选好 A4。
function syncCoverPaper(){
  if (coverFile && backFile && paperEl && paperEl.value === 'none') paperEl.value = 'a4';
}
function pickCover(which, f){
  if (!f) return;
  if (which === 'cover'){ coverFile = f; coverNEl.textContent = '已选择：' + f.name; dropCover.classList.add('has-file'); }
  else { backFile = f; backNEl.textContent = '已选择：' + f.name; dropBack.classList.add('has-file'); }
  syncCoverPaper();
  refreshBtn();
  checkPaper();
  updateStepper();
}
function clearCover(which){
  if (which === 'cover'){
    coverFile = null; coverFEl.value = ''; coverNEl.textContent = '';
    dropCover.classList.remove('has-file');
  } else {
    backFile = null; backFEl.value = ''; backNEl.textContent = '';
    dropBack.classList.remove('has-file');
  }
  refreshBtn();
  checkPaper();
  updateStepper();
}
dropCover.onclick = () => coverFEl.click();
dropBack.onclick  = () => backFEl.click();
coverFEl.onchange = () => pickCover('cover', coverFEl.files[0]);
backFEl.onchange  = () => pickCover('back',  backFEl.files[0]);
coverClearEl.onclick = (e) => { e.stopPropagation(); clearCover('cover'); };
backClearEl.onclick  = (e) => { e.stopPropagation(); clearCover('back'); };
[['dropCover', coverFEl, 'cover'], ['dropBack', backFEl, 'back']].forEach(([did, el, which]) => {
  const d = document.getElementById(did);
  ['dragover','dragenter'].forEach(ev => d.addEventListener(ev, e => { e.preventDefault(); d.classList.add('hot'); }));
  ['dragleave','drop'].forEach(ev => d.addEventListener(ev, e => { e.preventDefault(); d.classList.remove('hot'); }));
  d.addEventListener('drop', e => {
    const f = e.dataTransfer.files[0];
    if (f){ el.files = f; pickCover(which, f); }
  });
});

// 十六进制颜色 -> rgb(0~1)
function hexToRgb(hex){
  hex = (hex || '#000000').replace('#','');
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const n = parseInt(hex, 16) || 0;
  return { r: ((n>>16)&255)/255, g: ((n>>8)&255)/255, b: (n&255)/255 };
}
// 两个颜色的平均（用于渐变书脊上文字反色的亮度判断）
function avgHex(a, b){
  const x = hexToRgb(a), y = hexToRgb(b);
  const to = v => ('0' + Math.round(v*255).toString(16)).slice(-2);
  return '#' + to((x.r+y.r)/2) + to((x.g+y.g)/2) + to((x.b+y.b)/2);
}
// 书脊填充：纯色直接画矩形；渐变用多条横向细条模拟（顶=from，底=to）
function fillSpine(page, x, y, w, h, fill){
  if (fill.type === 'gradient'){
    const a = hexToRgb(fill.from), b = hexToRgb(fill.to);
    const steps = 80, sh = h / steps;
    for (let k = 0; k < steps; k++){
      const t = k / (steps - 1);
      page.drawRectangle({
        x, y: y + h - (k + 1) * sh,
        width: w, height: sh + 0.6,
        color: rgb(a.r + (b.r-a.r)*t, a.g + (b.g-a.g)*t, a.b + (b.b-a.b)*t)
      });
    }
  } else {
    const c = hexToRgb(fill.color);
    page.drawRectangle({ x, y, width: w, height: h, color: rgb(c.r, c.g, c.b) });
  }
}

// CLAMP(2026-10-05): 有些 PDF 的 CropBox 比 MediaBox 还大（不合规范，如微信下载的
// Little Fox 漫画跨页版：MediaBox 是 418×595 竖版单页、CropBox 却是 839 宽的整跨页）。
// 阅读器实际显示的是 MediaBox；若按 CropBox 嵌入就会把整个跨页内容都带进来。
// 取两者交集作为「真实可见区域」：正常书交集=CropBox，行为不变；坏框 PDF 自动纠正。
function visibleBoxOf(pg){
  const cb = pg.getCropBox();
  try {
    const mb = pg.getMediaBox();
    const x1 = Math.max(cb.x, mb.x), y1 = Math.max(cb.y, mb.y);
    const x2 = Math.min(cb.x + cb.width, mb.x + mb.width);
    const y2 = Math.min(cb.y + cb.height, mb.y + mb.height);
    if (x2 - x1 > 1 && y2 - y1 > 1) return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
  } catch(e){}
  return cb;
}

// 兼容 pdf-lib：某些 PDF（扫描件/特殊生成器）的页面缺少 /Contents，
// embedPage 会直接抛 "Can't embed page with missing Contents"。
// 嵌入前若发现缺失，补一个空 Contents 流即可。
// 2D 仿射矩阵乘法（safeEmbedPage 与批量嵌入共用）
function matMul(A, B){
  return [
    A[0]*B[0] + A[1]*B[2],
    A[0]*B[1] + A[1]*B[3],
    A[2]*B[0] + A[3]*B[2],
    A[2]*B[1] + A[3]*B[3],
    A[4]*B[0] + A[5]*B[2] + B[4],
    A[4]*B[1] + A[5]*B[3] + B[5]
  ];
}

// 批量嵌入用：把「可见区 bbox」+「旋转矩阵」组合成 pdf-lib 需要的 matrix。
// ⚠ pdf-lib 只在 matrix 为空时才自动做 -bbox 平移；传了矩阵就必须自己把平移乘进去，
// 否则内容会整体偏移（12-14 批量改造时踩过：拼版产物边缘被裁掉一圈）。
function embedMatrixFor(bbox, rotationMatrix){
  const T = [1, 0, 0, 1, -bbox.left, -bbox.bottom];
  return matMul(T, rotationMatrix || [1, 0, 0, 1, 0, 0]);
}

async function safeEmbedPage(out, srcDoc, srcPage, transformationMatrix, bboxOverride){
  if (!srcPage.node.Contents()){
    srcPage.node.set(PDFName.of('Contents'), srcDoc.context.stream(''));
  }
  // 默认按 CropBox∩MediaBox 嵌入：裁剪到 PDF 作者定义的可见区域。
  // SPLIT(2026-10-05): bboxOverride 允许调用方只嵌入可见区域的一部分（跨页版左右拆分用），
  // 坐标为未旋转页面绝对坐标（与 CropBox 同一坐标系）。
  const cb = visibleBoxOf(srcPage);
  const bbox = bboxOverride || { left: cb.x, bottom: cb.y, right: cb.x + cb.width, top: cb.y + cb.height };
  // pdf-lib embedPage 的 BBox 只负责裁剪，不会把内容平移回原点（见 PDFPageEmbedder：
  // 只有不传矩阵时才用 boundingBoxAdjustedMatrix 平移）。所以我们要自己把「嵌入区域」的
  // 左下角平移到 (0,0)：传了自定义矩阵时 pdf-lib 不会兜底，平移量必须取 bbox 原点，
  // 而不是整页 cb 原点 —— 否则取子区域（半页/跨页拆分）时内容不居中、右半页会串成左半页。
  // FIX(2026-10-13): T 由 -cb 改为 -bbox；整页嵌入时 bbox===cb，行为与旧版完全一致。
  const T = [1, 0, 0, 1, -bbox.left, -bbox.bottom];
  const R = transformationMatrix || [1, 0, 0, 1, 0, 0];
  const mul = (A, B) => [
    A[0] * B[0] + A[1] * B[2],
    A[0] * B[1] + A[1] * B[3],
    A[2] * B[0] + A[3] * B[2],
    A[2] * B[1] + A[3] * B[3],
    A[4] * B[0] + A[5] * B[2] + B[4],
    A[4] * B[1] + A[5] * B[3] + B[5]
  ];
  return await out.embedPage(srcPage, bbox, mul(T, R));
}

// 给页面内容加一个「本页矩形」裁剪：之后绘制的东西不会溢出到页面外。
// —— 折页复原现在用「整页嵌一次、左右两页共用」，必须靠它把溢出的一半裁掉。
function clipPageRect(page, w, h){
  page.pushOperators(
    PDFLib.pushGraphicsState(),
    PDFLib.moveTo(0, 0), PDFLib.lineTo(w, 0), PDFLib.lineTo(w, h), PDFLib.lineTo(0, h),
    PDFLib.closePath(), PDFLib.clip(), PDFLib.endPath()
  );
}

// 把源页 /Rotate 烘焙进 Form XObject 的 Matrix 里。
// 这样嵌入的内容本身已经处于阅读方向摆正、且在 [0,w]×[0,h] 框内的状态，
// 后续 drawPage 不需要再传 rotation/rotate，避免 pdf-lib 旋转支点在 (0,0) 把内容推出页面。
function bakeMatrix(rotDeg, w, h){
  switch ((((rotDeg % 360) + 360) % 360)) {
    case 0:   return [ 1, 0, 0, 1, 0, 0];
    case 90:  return [ 0, 1,-1, 0, h, 0];
    case 180: return [-1, 0, 0,-1, w, h];
    case 270: return [ 0,-1, 1, 0, 0, w];
  }
  return [1, 0, 0, 1, 0, 0];
}

// 嵌入封面/封底（图片或 PDF 首页）
async function embedCoverFace(out, file){
  const bytes = new Uint8Array(await file.arrayBuffer());
  const t = (file.type || '').toLowerCase();
  const name = file.name.toLowerCase();
  if (t.includes('pdf') || name.endsWith('.pdf')){
    const src = await loadPdfBytes(bytes);
    return { kind:'page', obj: await safeEmbedPage(out, src, src.getPage(0)) };
  }
  if (t.includes('png') || name.endsWith('.png')) return { kind:'img', obj: await out.embedPng(bytes) };
  return { kind:'img', obj: await out.embedJpg(bytes) };
}
function drawFace(page, emb, x, y, Wp, Hp){
  if (!emb) return;
  if (emb.kind === 'page') page.drawPage(emb.obj, { x, y, width:Wp, height:Hp });
  else page.drawImage(emb.obj, { x, y, width:Wp, height:Hp });
}

// 生成书皮 PDF（封底 + 书脊 + 封面，从左到右）
function checkPaper(){
  if (!paperHint) return;
  const MM = 2.834645669;
  const K66 = coverScaleEl && coverScaleEl.checked ? (1 / 0.9705) : 1;   // 66党放大：抵消小程序 97.05% 压缩
  const SIZES = { A4:[210,297], A5:[148,210], B5:[182,257] };
  const [sw, sh] = SIZES[sizeVal] || SIZES.A4;
  let W, H;
  if (orient === 'portrait'){ W = sw; H = sh; } else { W = sh; H = sw; }
  const Wp = W * MM * K66, Hp = H * MM * K66;
  const spineMM = parseFloat(spineEl.value) || 0;
  const spineP = spineMM * MM * K66;
  const paperVal = paperEl ? paperEl.value : 'none';
  // 封面+封底都传时默认按 A4 判断（拆两张 A4 打印）；其余用所选纸张
  let effPaper = paperVal;
  if (coverFile && backFile && effPaper === 'none') effPaper = 'a4';
  // 最宽的一张书皮 = 封面+书脊（或 封底+书脊），都是 Wp+书脊
  const maxWmm = (Wp + spineP) / MM;
  const Hmm = Hp / MM;
  if (effPaper === 'none'){ paperHint.textContent = ''; return; }
  const PAPERS = { a3:[297,420], a4:[210,297], a5:[148,210], b5:[182,257] };
  const [pw0, ph0] = PAPERS[effPaper];
  const fits = (maxWmm <= pw0 && Hmm <= ph0) || (maxWmm <= ph0 && Hmm <= pw0);
  if (!fits){
    paperHint.innerHTML = '<span style="color:#ff5c5c">⚠️ 书皮约 ' + maxWmm.toFixed(0) + '×' + Hmm.toFixed(0) + ' mm，比 ' + effPaper.toUpperCase() + ' 大，将自动按原尺寸导出（不嵌入纸张）。</span>';
  } else {
    paperHint.textContent = '';
  }
}

// 在书脊区域绘制：纯色/渐变填充 +（可选）横排书名 +（可选）正放序列号
async function drawSpineContent(out, page, x, y, w, h){
  fillSpine(page, x, y, w, h, spineFill);
  const spineLumColor = spineFill.type === 'gradient'
    ? avgHex(spineFill.from, spineFill.to) : spineFill.color;
  const cr = hexToRgb(spineLumColor);
  const MM = 2.834645669;
  // ⑥ 书脊文字（封面侧在上、封底侧在下，从上往下读）
  const raw = (spineTxtEl.value || '');
  const stRender = raw.replace(/\s+$/, '');
  if (stRender.trim() && w > 1){
    const visLen = stRender.trim().length;
    const lum = (cr.r*299 + cr.g*587 + cr.b*114) / 1000;
    const txtColor = lum > 0.6 ? '#000000' : '#ffffff';
    const S = 2;
    const canvas = document.createElement('canvas');
    canvas.width  = Math.max(1, Math.round(w * S));
    canvas.height = Math.max(1, Math.round(h * S));
    const ctx = canvas.getContext('2d');
    let fsize = Math.min(w * 0.82, (h - 5 * MM) / visLen) * S;
    fsize = Math.max(8 * S, fsize);
    ctx.font = fsize + 'px sans-serif';
    ctx.fillStyle = txtColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.translate(canvas.width / 2, 5 * MM * S + fsize / 2);
    ctx.rotate(Math.PI / 2);
    ctx.fillText(stRender, 0, 0);
    const b64 = canvas.toDataURL('image/png').split(',')[1];
    const pngBytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const img = await out.embedPng(pngBytes);
    page.drawImage(img, { x, y, width: w, height: h });
  }
  // ⑦ 序列号（书脊底部正放；句首空格上移；留空不印）
  const snRaw = spineSnEl.value || '';
  const snLead = (snRaw.match(/^ */) || [''])[0].length;
  const sn = snRaw.replace(/^\s+/, '').trim();
  if (sn && w > 1){
    const snLum = hexToRgb(spineLumColor);
    const snTxt = ((snLum.r*299 + snLum.g*587 + snLum.b*114)/1000) > 0.6 ? '#000000' : '#ffffff';
    const S = 2;
    const cw = Math.max(1, Math.round(w * S));
    const chh = Math.max(1, Math.round(h * S));
    const c2 = document.createElement('canvas');
    c2.width = cw; c2.height = chh;
    const x2 = c2.getContext('2d');
    let f = Math.min(w * 0.82, (h / MM) * 0.9) * S;
    x2.font = f + 'px sans-serif';
    const maxW = cw - 4 * S;
    const w0 = x2.measureText(sn).width;
    if (w0 > maxW){ f *= maxW / w0; x2.font = f + 'px sans-serif'; }
    x2.fillStyle = snTxt;
    x2.textAlign = 'center';
    x2.textBaseline = 'bottom';
    const upMM = 12 + snLead * 4;
    x2.fillText(sn, cw / 2, chh - upMM * MM * S);
    const b64b = c2.toDataURL('image/png').split(',')[1];
    const pngB = Uint8Array.from(atob(b64b), c => c.charCodeAt(0));
    const imgB = await out.embedPng(pngB);
    page.drawImage(imgB, { x, y, width: w, height: h });
  }
}

async function coverGenerate(){
  if (!(coverFile || backFile)){ msgEl.textContent = '请至少上传封面或封底'; return; }
  if (isHarmonyOS && (inWeChat || inQQ)){
    msgEl.textContent = '⚠️ 当前是鸿蒙系统的微信 / QQ 内置浏览器，无法直接保存文件。\n请点右上角「···」→「在浏览器打开」（华为浏览器或 Chrome），重新打开本页后再点“生成新 PDF”即可下载。';
    return;
  }
  btnEl.disabled = true;
  msgEl.textContent = '处理中…（封面越大越慢，请稍候）';
  try {
    const MM = 2.834645669;
    const K66 = coverScaleEl && coverScaleEl.checked ? (1 / 0.9705) : 1;   // 66党放大：抵消小程序 97.05% 压缩
    const SIZES = { A4:[210,297], A5:[148,210], B5:[182,257] };
    const [sw, sh] = SIZES[sizeVal] || SIZES.A4;
    let W, H;
    if (orient === 'portrait'){ W = sw; H = sh; } else { W = sh; H = sw; }
    const Wp = W * MM * K66, Hp = H * MM * K66;
    const spineMM = parseFloat(spineEl.value) || 0;
    const spineP = spineMM * MM * K66;
    // 自动判断输出：封面+封底都传 → 拆两张（A4 打印）；只传一个 → 单张（那个+书脊）
    const both = coverFile && backFile;
    const PAPERS = { a3:[297,420], a4:[210,297], a5:[148,210], b5:[182,257] };
    const paperVal = paperEl ? paperEl.value : 'none';
    // 拆两张时默认按 A4 打印（家用打印机）
    let effPaper = paperVal;
    if (both && effPaper === 'none') effPaper = 'a4';

    // 1) 决定要生成的“书皮张”（每张由若干段组成：封面/封底/书脊）
    let sheets = [];
    if (both){
      // 封面+书脊 一张，封底 一张 → 两张 A4 打印
      sheets.push({ segs:[{t:'spine'},{t:'face',file:coverFile}], name:'cover_front.pdf', label:'封面+书脊' });
      sheets.push({ segs:[{t:'face',file:backFile}],            name:'cover_back.pdf',  label:'封底' });
    } else if (coverFile){
      sheets.push({ segs:[{t:'spine'},{t:'face',file:coverFile}], name:'cover.pdf', label:'封面+书脊' });
    } else if (backFile){
      sheets.push({ segs:[{t:'face',file:backFile},{t:'spine'}], name:'cover.pdf', label:'封底+书脊' });
    }
    if (sheets.length === 0){ msgEl.textContent = '请至少上传封面或封底'; btnEl.disabled = false; return; }

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const produced = [];
    let anyTooBig = false;
    for (let i = 0; i < sheets.length; i++){
      const sh = sheets[i];
      // 这张书皮的真实宽度/高度（pt）
      let sheetW = 0;
      for (const seg of sh.segs) sheetW += (seg.t === 'spine' ? spineP : Wp);
      const sheetH = Hp;
      // 导出纸张：按所选纸张居中放置，放不下则按原尺寸导出
      let pageW = sheetW, pageH = sheetH, ox = 0, oy = 0, tooBig = false, orientName = '';
      if (effPaper !== 'none' && PAPERS[effPaper]){
        const [pw0, ph0] = PAPERS[effPaper];
        const cw = sheetW / MM, ch = sheetH / MM;
        let pw = pw0, ph = ph0;
        if (!(cw <= pw && ch <= ph)){
          if (cw <= ph && ch <= pw){ pw = ph0; ph = pw0; }
          else { pw = cw; ph = ch; tooBig = true; }
        }
        if (!tooBig) orientName = (pw > ph ? '（' + effPaper.toUpperCase() + ' 横向）' : '（' + effPaper.toUpperCase() + ' 竖向）');
        pageW = pw * MM; pageH = ph * MM;
        ox = (pageW - sheetW) / 2; oy = (pageH - sheetH) / 2;
      }
      const out = await PDFDocument.create();
      const page = out.addPage([pageW, pageH]);
      let cx = ox;
      for (const seg of sh.segs){
        if (seg.t === 'face'){
          drawFace(page, await embedCoverFace(out, seg.file), cx, oy, Wp, Hp);
          cx += Wp;
        } else {
          await drawSpineContent(out, page, cx, oy, spineP, Hp);
          cx += spineP;
        }
      }
      const outBytes = await out.save({ objectsPerTick: 500 });
      doDownload(new Blob([outBytes], { type:'application/pdf' }), sh.name);
      produced.push({ label: sh.label, wmm: (sheetW/MM).toFixed(1), hmm: (sheetH/MM).toFixed(1), orientName });
      anyTooBig = anyTooBig || tooBig;
      if (i < sheets.length - 1) await sleep(700);   // 多文件下载间隔，避免被浏览器拦截
    }
    // 汇总提示
    const lines = produced.map(p => '· ' + p.label + '：' + p.wmm + ' mm × ' + p.hmm + ' mm' + p.orientName);
    let tail;
    if (both){
      tail = '已拆成 ' + produced.length + ' 张'
        + (anyTooBig ? '（其中某张比所选纸张大，已按原尺寸导出，请改用更大的纸或选“实际尺寸”）。' : '（A4 打印即可），对齐书脊拼合：封面+书脊 那张的书脊边与封底对齐粘/压合。');
    } else {
      tail = (effPaper === 'none' || anyTooBig)
        ? '整张打印，沿书脊两侧折起包住内页即可。' + (anyTooBig ? '（书皮比所选纸张大，已按原尺寸导出，纸张选择被忽略）' : '')
        : '已按真实尺寸居中放在所选纸张上，打印机选对应纸张即可，书皮大小不变。';
    }
    const sizeNote = K66 > 1
      ? '<br>📐 66党放大已生效：内页 ' + W + '×' + H + ' → <b>' + (W*K66).toFixed(1) + '×' + (H*K66).toFixed(1) + ' mm</b>，书脊 ' + spineMM + ' → <b>' + (spineMM*K66).toFixed(2) + ' mm</b>（小程序压到 97.05% 后正好回到真实尺寸）。'
      : '';
    msgEl.innerHTML = '✅ 已生成书皮（内页各 ' + W + ' mm，书脊 ' + spineMM + ' mm）：<br>' + lines.join('<br>') + '<br>' + tail + sizeNote;
  } catch (e) {
    msgEl.textContent = '出错了：' + e;
  } finally {
    btnEl.disabled = false;
  }
}

// 归一化页面可见区（CropBox；缺失时用 MediaBox），并把倒置框（负宽高）摆正。
// —— 有些 PDF 的框是倒置的（y0 > y1）。2026-12-05 实测有两种坏法，别只防一种：
//    ① MediaBox 倒置 [595 842 0 0]：getSize() 直接返回 -595×-842 → 缩放系数为负 → 内容镜像并飞出页面。
//    ② CropBox 倒置（MediaBox 正常）：getSize() 走 MediaBox 拿到正数，尺寸没错，
//       但原点变成 (595,842)，拿 cb.x/cb.y 做平移就把内容推出页外（空白页或只剩一角）。
//    统一 min/max 摆正后，尺寸和原点两个坑一起解决。
function normalizedVisibleBox(page){
  let b;
  try { b = page.getCropBox(); } catch (e) { b = page.getMediaBox(); }
  if (!b) b = page.getMediaBox();
  const x0 = Math.min(b.x, b.x + b.width),  x1 = Math.max(b.x, b.x + b.width);
  const y0 = Math.min(b.y, b.y + b.height), y1 = Math.max(b.y, b.y + b.height);
  return { x0, y0, w: x1 - x0, h: y1 - y0 };
}

// 把 copyPages 复制来的页面按可见区 vb 缩放后摆到 (dx,dy)，并用内容流 clip 裁掉可见区外的内容。
// —— 必须用 clip：像「MediaBox 是双页展开、CropBox 只框其中一页」的 PDF，直接删 CropBox 会露出整张双页。
function placeCopiedPage(page, out, vb, scale, dx, dy){
  const tx = dx - scale * vb.x0, ty = dy - scale * vb.y0;
  try { page.node.normalizedEntries(); } catch (e) {}   // 确保 Resources 齐全、原内容被 q…Q 包住
  const pre = 'q\n' + scale.toFixed(6) + ' 0 0 ' + scale.toFixed(6) + ' ' + tx.toFixed(3) + ' ' + ty.toFixed(3) + ' cm\n'
    + vb.x0.toFixed(3) + ' ' + vb.y0.toFixed(3) + ' ' + vb.w.toFixed(3) + ' ' + vb.h.toFixed(3) + ' re W n\n';
  const post = '\nQ\n';
  const preRef  = out.context.register(out.context.flateStream(pre));
  const postRef = out.context.register(out.context.flateStream(post));
  const cur = page.node.get(PDFName.of('Contents'));
  const list = [preRef];
  if (cur){
    const resolved = (cur instanceof PDFRef) ? out.context.lookup(cur) : cur;
    if (resolved instanceof PDFArray) list.push(...resolved.asArray());
    else list.push(cur);
  }
  list.push(postRef);
  page.node.set(PDFName.of('Contents'), out.context.obj(list));
}

// 配对规则（1-indexed 页码对 [左, 右]）
function pairsFor(mode, total){
  const res = [];
  if (mode === 'fold'){
    // 一张一折：每 4 个 PDF 页 = 1 张纸，各自对折成 4 页小节（每张纸单独折）
    for (let k = 0; k < total / 4; k++){
      const a = 4 * k + 1;
      res.push([a + 3, a]);        // (a+3, a)
      res.push([a + 1, a + 2]);    // (a+1, a+2)
    }
  } else if (mode === 'fold4'){
    // 四张一折：每 4 张纸 = 1 个大节（16 个 PDF 页），节内用骑马钉嵌套排版，
    // 4 张纸一起对折；多个大节叠放成书。节与节之间不跨页嵌套（不同于整本“整体对折”）。
    const SHEETS = 4;                  // 每次一起折的纸张数
    const pPerSection = 4 * SHEETS;    // 每节 PDF 页数 = 16
    for (let base = 0; base < total; base += pPerSection){
      const sectionPages = Math.min(pPerSection, total - base);
      const sp = Math.ceil(sectionPages / 4) * 4;   // 节内页数（向上取到 4 的倍数，不足补空白）
      for (let s = 0; s < sp / 4; s++){              // sp/4 张纸 = 该节张数
        res.push([base + (sp - 2 * s),     base + (2 * s + 1)]);   // 正面 (N-2s, 2s+1) 全局化
        res.push([base + (2 * s + 2),      base + (sp - 2 * s - 1)]); // 反面 (2s+2, N-2s-1)
      }
    }
  } else if (mode === 'fold6'){
    // 六张一折：每 6 张纸 = 1 个大节（24 个 PDF 页），节内用骑马钉嵌套排版，
    // 6 张纸一起对折；多个大节叠放成书。节与节之间不跨页嵌套（不同于整本“整体对折”）。
    const SHEETS = 6;                  // 每次一起折的纸张数
    const pPerSection = 4 * SHEETS;    // 每节 PDF 页数 = 24
    for (let base = 0; base < total; base += pPerSection){
      const sectionPages = Math.min(pPerSection, total - base);
      const sp = Math.ceil(sectionPages / 4) * 4;   // 节内页数（向上取到 4 的倍数，不足补空白）
      for (let s = 0; s < sp / 4; s++){              // sp/4 张纸 = 该节张数
        res.push([base + (sp - 2 * s),     base + (2 * s + 1)]);   // 正面 (N-2s, 2s+1) 全局化
        res.push([base + (2 * s + 2),      base + (sp - 2 * s - 1)]); // 反面 (2s+2, N-2s-1)
      }
    }
  } else if (mode === 'side'){
    // 左右并排（对开双页 / 2-up 扫描）：第 j 张纸的左半 = 原第 2j-1 页，右半 = 原第 2j 页。
    // 与其他折法不同，这里**不重排** —— 切开就是自然阅读顺序（1,2,3,4…）。
    for (let j = 1; j <= total / 2; j++) res.push([2 * j - 1, 2 * j]);
  } else {
    const S = total / 4;
    for (let s = 0; s < S; s++){
      res.push([total - 2 * s, 2 * s + 1]);        // 正面 (N-2s, 2s+1)
      res.push([2 * s + 2, total - 2 * s - 1]);    // 反面 (2s+2, N-2s-1)
    }
  }
  return res;
}

// 兼容各浏览器的下载（含内置浏览器兜底）
function doDownload(blob, filename){
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { try { document.body.removeChild(a); } catch(e){} }, 1000);
  // 兜底仅针对移动端内置浏览器（iOS/Android 微信/QQ）才需要；
  // 桌面与常规手机浏览器用 a.click() 已能正常下载，再开新标签页会造成重复保存，故此处限制条件
  const ua2 = navigator.userAgent.toLowerCase();
  const isMobile = /android|iphone|ipad|ipod|mobile|harmonyos|openharmony/.test(ua2);
  const needFallback = isMobile && (inWeChat || inQQ);
  if (needFallback) setTimeout(() => {
    const w = window.open(url, '_blank');
    if (w) msgEl.textContent += '\n（若未自动下载，请在打开的新标签页中保存该 PDF）';
    setTimeout(() => URL.revokeObjectURL(url), 8000);
  }, 1500);
  else setTimeout(() => URL.revokeObjectURL(url), 8000);
}

// 生成提取 PDF：解析页码范围，按“独立文件 / 合并文件”导出
function parsePages(spec, N){
  const out = new Set();
  const parts = spec.split(/[,，]/).map(x => x.trim()).filter(Boolean);
  if (!parts.length) return [];
  for (const p of parts){
    if (p.indexOf('-') >= 0){
      const seg = p.split('-').map(x => parseInt(x, 10));
      if (seg.length !== 2 || !Number.isInteger(seg[0]) || !Number.isInteger(seg[1]) || seg[0] < 1 || seg[1] < 1) return null;
      const lo = Math.min(seg[0], seg[1]), hi = Math.max(seg[0], seg[1]);
      for (let i = lo; i <= hi; i++) out.add(i);
    } else {
      const n = parseInt(p, 10);
      if (!Number.isInteger(n) || n < 1) return null;
      out.add(n);
    }
  }
  const sorted = [...out].sort((a, b) => a - b);
  if (sorted[sorted.length - 1] > N) return null;
  return sorted;
}

async function extractGenerate(){
  if (!fileObj) { msgEl.textContent = '请先选一个 PDF 文件'; return; }
  if (isHarmonyOS && (inWeChat || inQQ)){
    msgEl.textContent = '⚠️ 当前是鸿蒙系统的微信 / QQ 内置浏览器，无法直接保存文件。\n请点右上角「···」→「在浏览器打开」（华为浏览器或 Chrome），重新打开本页后再点“生成新 PDF”即可下载。';
    return;
  }
  const spec = (pageRangesEl && pageRangesEl.value || '').trim();
  if (!spec){ msgEl.textContent = '⚠️ 请先输入页码（支持单页与范围，如 1-4,8）。'; return; }
  btnEl.disabled = true;
  msgEl.textContent = '处理中…（PDF 越大越慢，请稍候）';
  try {
    const src = await loadPdf(fileObj);
    const N = src.getPageCount();
    const pages = parsePages(spec, N);
    if (pages === null){ msgEl.textContent = '⚠️ 页码格式有误或超出范围（文件共 ' + N + ' 页）。例：1-4,8 或 2-4，6-8'; btnEl.disabled = false; return; }
    if (!pages.length){ msgEl.textContent = '⚠️ 没有可提取的页码。'; btnEl.disabled = false; return; }

    if (extractOut === 'merged'){
      const out = await PDFDocument.create();
      for (const p of pages){
        const pg = src.getPage(p - 1);
        const cb = visibleBoxOf(pg);
        const emb = await safeEmbedPage(out, src, pg);
        const np = out.addPage([cb.width, cb.height]);
        np.drawPage(emb, { x:0, y:0, width: cb.width, height: cb.height });
      }
      await finalizeDoc(out, 'extract_' + fileObj.name);
      msgEl.textContent = '✅ 已提取 ' + pages.length + ' 页（共 ' + N + ' 页），合并为一个 PDF 开始下载：' + pages.join(',') + ecSuffix();
    } else {
      let ok = 0;
      for (let i = 0; i < pages.length; i++){
        const p = pages[i];
        const out = await PDFDocument.create();
        const pg = src.getPage(p - 1);
        const cb = visibleBoxOf(pg);
        const emb = await safeEmbedPage(out, src, pg);
        const np = out.addPage([cb.width, cb.height]);
        np.drawPage(emb, { x:0, y:0, width: cb.width, height: cb.height });
        await finalizeDoc(out, 'p' + p + '_' + fileObj.name);
        ok++;
      }
      msgEl.textContent = '✅ 已提取 ' + ok + ' 页为 ' + ok + ' 个独立 PDF（共 ' + N + ' 页）：' + pages.join(',') + ecSuffix();
    }
  } catch (e) {
    msgEl.textContent = '出错了：' + e;
  } finally {
    btnEl.disabled = false;
  }
}

// A4 切 B5：把每页 PDF 内容按原比例居中放进所选 B5 框，整张落在 A4 白纸上（打印后裁边得 B5）
// A4 切小：把内容按比例缩进 A4 上的内页框（B5/A5），打印后裁边即得小册子。
// opts（可选）：链条模式传入 { srcDoc, inner:'small'|'large'|'a5', place:'center'|'edge', k66, chain:true }
async function a4tob5Generate(opts){
  opts = opts || {};
  if (!opts.srcDoc && !fileObj){ msgEl.textContent = '请先选一个 PDF 文件'; return; }
  if (isHarmonyOS && (inWeChat || inQQ)){
    msgEl.textContent = '⚠️ 当前是鸿蒙系统的微信 / QQ 内置浏览器，无法直接保存文件。\n请点右上角「···」→「在浏览器打开」（华为浏览器或 Chrome），重新打开本页后再点“生成新 PDF”即可下载。';
    return;
  }
  btnEl.disabled = true;
  msgEl.textContent = '处理中…（PDF 越大越慢，请稍候）';
  try {
    const MM = 2.834645669;
    const a4w = 210 * MM, a4h = 297 * MM;                 // A4 白纸（pt）
    const SIZES = { small:[176,250], large:[182,257], a5:[148,210] };   // 内页尺寸（mm）
    const SIZELABEL = { small:'小B5', large:'大B5', a5:'A5' };
    const key = opts.inner || a4tob5Size;
    const [baseW, baseH] = SIZES[key];
    const k66On = (opts.k66 === undefined) ? a4tob5ScaleK66 : !!opts.k66;
    const K66 = k66On ? (1 / 0.9705) : 1;               // 66党放大：抵消小程序 97.05% 压缩
    const bwMm = baseW * K66, bhMm = baseH * K66;
    const bw = bwMm * MM, bh = bhMm * MM;
    const edge = ((opts.place || a4tob5PlaceMode) === 'edge');  // 顶格左右交替：需沿长边双面，只裁右+下

    const src = opts.srcDoc || await loadPdf(fileObj);
    const N = src.getPageCount();

    // 旋转页会让"缩放 + 平移"的坐标基准错乱，先明确拦下（书类内页几乎不会有）
    for (let i = 0; i < N; i++){
      const rot = src.getPage(i).getRotation().angle % 360;
      if (rot !== 0){
        throw new Error('这个 PDF 第 ' + (i + 1) + ' 页带旋转（' + rot + '°），暂不支持 A4 切小。\n请先用 PDF 工具把页面旋转"应用/拍平"后再试。');
      }
    }

    // ★ 用 copyPages 原样搬运整页：图片流不重新编码 → 体积≈源文件、清晰度零损失。
    //   不用 embedPage + drawPage（会重封装图片，PNG 位图型 PDF 会暴胀数倍甚至卡死）。
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((page, i) => {
      const vb = normalizedVisibleBox(page);
      const scale = Math.min(bw / vb.w, bh / vb.h);       // 按可见区原比例放进 B5 框（contain，不变形）
      const dW = vb.w * scale, dH = vb.h * scale;
      let boxX, boxY;
      if (edge){
        // 顶格：B5 框贴纸张上边；奇数页贴左边、偶数页贴右边
        boxX = ((i + 1) % 2 === 1) ? 0 : (a4w - bw);
        boxY = a4h - bh;
      } else {
        boxX = (a4w - bw) / 2; boxY = (a4h - bh) / 2;     // 居中
      }
      const dx = boxX + (bw - dW) / 2, dy = boxY + (bh - dH) / 2;
      placeCopiedPage(page, out, vb, scale, dx, dy);      // 缩放 + 平移 + 按可见区裁剪
      page.setMediaBox(0, 0, a4w, a4h);                   // 显式归零：倒置 MediaBox 若沿用旧 y 原点会把内容推出页面
      // 旧裁剪框会盖掉放大后的内容，删掉让它回落到 MediaBox
      try { page.node.delete(PDFName.of('CropBox')); } catch (e) {}
      out.addPage(page);
    });
    if (opts.chain) return { doc: out, meta: { pages: N, inner: SIZELABEL[key], wMm: bwMm, hMm: bhMm, edge: edge, k66: k66On } };
    await finalizeDoc(out, 'A4切小_' + fileObj.name);
    const placeTip = edge
      ? `顶格左右交替：内页框贴纸张上边，奇数页贴左边、偶数页贴右边。\n用 A4 纸「沿长边双面」打印后，沿【右边 + 下边】两刀裁切即得 ${SIZELABEL[key]}，无需裁四边。`
      : `已居中放进 A4 上的 ${bwMm}×${bhMm} mm（${SIZELABEL[key]}）白框内${K66 > 1 ? '（已 66党放大，小程序压完回到真实尺寸）' : ''}。\n用 A4 纸打印后，沿内页框裁掉四周白边，即得 ${SIZELABEL[key]} 大小资料。`;
    msgEl.textContent = `✅ 已生成：${N} 页内容，输出为 ${bwMm}×${bhMm} mm（${SIZELABEL[key]}${K66 > 1 ? '，已66党放大' : ''}）的 A4 打印稿。\n${placeTip}` + ecSuffix();
  } catch (e) {
    msgEl.textContent = '出错了：' + e;
  } finally {
    btnEl.disabled = false;
  }
}

// 靠边放放：非标准比例内页，按原比例最大化放入所选底页（A4 / 大B5），靠边摆放（奇数页靠右、偶数页靠左，垂直居中）。
// 靠边放放：把内容按原比例最大化放进底页并靠边（奇数页靠右、偶数页靠左）。
// opts（可选）：链条模式传入 { srcDoc, base:'a4'|'b5', chain:true }；不传时行为与原来一致。
async function edgeplaceGenerate(opts){
  opts = opts || {};
  if (!opts.srcDoc && !fileObj){ msgEl.textContent = '请先选一个 PDF 文件'; return; }
  if (isHarmonyOS && (inWeChat || inQQ)){
    msgEl.textContent = '⚠️ 当前是鸿蒙系统的微信 / QQ 内置浏览器，无法直接保存文件。\n请点右上角「···」→「在浏览器打开」（华为浏览器或 Chrome），重新打开本页后再点“生成新 PDF”即可下载。';
    return;
  }
  btnEl.disabled = true;
  msgEl.textContent = '处理中…（PDF 越大越慢，请稍候）';
  try {
    const MM = 2.834645669;
    const PAPERS = { a4:[210,297], b5:[182,257] };        // 底页尺寸（mm）
    const PAPELABEL = { a4:'A4', b5:'大B5' };
    const key = opts.base || edgeplaceSize;
    const [pwMm, phMm] = PAPERS[key];
    // 装订边（mm）：留白固定落在装订侧（奇数页左侧、偶数页右侧）
    const rawGutter = (opts.gutter !== undefined && opts.gutter !== null) ? Number(opts.gutter) : edgeplaceGutterMm;
    const gutterMm = Number.isFinite(rawGutter) ? Math.max(0, rawGutter) : 0;
    if (gutterMm > pwMm * 0.4){
      throw new Error('装订边 ' + gutterMm + ' mm 太大：底页只有 ' + pwMm + ' mm 宽，最多留 ' + (pwMm * 0.4).toFixed(0) + ' mm。');
    }
    const pw = pwMm * MM, ph = phMm * MM;                 // 底页（pt）
    const src = opts.srcDoc || await loadPdf(fileObj);
    const N = src.getPageCount();

    // 旋转页会让"缩放 + 平移"的坐标基准错乱，先明确拦下（书类内页几乎不会有）
    for (let i = 0; i < N; i++){
      const rot = src.getPage(i).getRotation().angle % 360;
      if (rot !== 0){
        throw new Error('这个 PDF 第 ' + (i + 1) + ' 页带旋转（' + rot + '°），暂不支持靠边放放。\n请先用 PDF 工具把页面旋转"应用/拍平"后再试。');
      }
    }

    // ★ 用 copyPages 原样搬运整页：图片流不重新编码 → 体积≈源文件、清晰度零损失。
    //   不用 embedPage + drawPage（会重封装图片，PNG 位图型 PDF 会暴胀数倍甚至卡死）。
    // FIX(2026-12-14): 原来 scale = min(pw/w, ph/h)（最大化铺满），A5→A4 这种同比例纸型
    // 缩放后宽 209.3mm / 纸宽 210mm —— 只剩 0.69mm 可移动，肉眼等于"没靠边"、装订边等于 0。
    // 改成按「底页宽 − 装订边」缩放，留白必然出现在装订侧，且奇偶页镜像对称。
    const gutterPt = gutterMm * MM;
    const availW = pw - gutterPt;
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, src.getPageIndices());
    let realGutterMm = gutterMm;                            // 实际留白（高度是瓶颈时会更宽）
    pages.forEach((page, i) => {
      const vb = normalizedVisibleBox(page);
      const scale = Math.min(availW / vb.w, ph / vb.h);      // contain 进「可用宽 × 页高」（不变形）
      const dW = vb.w * scale, dH = vb.h * scale;
      const odd = (i % 2 === 0);                           // 第 1,3,5… 页为奇数页
      const dx = odd ? (pw - dW) : 0;                      // 奇数页靠右、偶数页靠左
      const dy = (ph - dH) / 2;                            // 垂直居中
      if (i === 0) realGutterMm = (pw - dW) / MM;
      placeCopiedPage(page, out, vb, scale, dx, dy);       // 缩放 + 平移 + 按可见区裁剪
      page.setMediaBox(0, 0, pw, ph);                      // 显式归零：倒置 MediaBox 若沿用旧 y 原点会把内容推出页面
      // 旧裁剪框会盖掉放大后的内容，删掉让它回落到 MediaBox
      try { page.node.delete(PDFName.of('CropBox')); } catch (e) {}
      out.addPage(page);
    });
    if (opts.chain) return { doc: out, meta: { pages: N, sheet: PAPELABEL[key], wMm: pwMm, hMm: phMm, gutterMm: +realGutterMm.toFixed(1) } };
    await finalizeDoc(out, '靠边_' + fileObj.name);
    const gutterText = realGutterMm >= 0.5
      ? `装订边 ${realGutterMm.toFixed(1)} mm（奇数页留左侧、偶数页留右侧）`
      : '未留装订边（已铺满）';
    msgEl.textContent = `✅ 已生成：${N} 页内容，放入 ${PAPELABEL[key]}（${pwMm}×${phMm} mm），${gutterText}，垂直居中。\n用 ${PAPELABEL[key]} 纸打印后，沿内容外侧边裁切即可，左册装订不影响阅读。` + ecSuffix();
  } catch (e) {
    msgEl.textContent = '出错了：' + e;
  } finally {
    btnEl.disabled = false;
  }
}

// 增删 PDF：在原始文件基础上批量 增加 / 删减 / 替换（三种可一次同时完成；所有页码均指原始文件页码）
// 增删 PDF：删页 / 插空白页 / 插别的 PDF / 替换单页。
// opts（可选）：链条模式传入 { srcDoc, ops:['add'|'del'], del, addAt, blank, addCount, addFileObj, chain:true }
// 注意：单工具模式下一次算完（插入位置按原文件页码）；链条里若要「先删后增」，编排层会调用两次。
async function editpdfGenerate(opts){
  opts = opts || {};
  const _ops = opts.ops ? new Set(opts.ops) : editpdfOps;
  const _delRaw = (opts.del !== undefined) ? String(opts.del) : (editpdfDelPages ? editpdfDelPages.value : '');
  const _addAtRaw = (opts.addAt !== undefined) ? String(opts.addAt) : (editpdfAddPos ? editpdfAddPos.value : '');
  const _addFileObj = opts.addFileObj || editpdfAddFileObj;
  const _blankOn = (opts.blank !== undefined) ? !!opts.blank : !!(editpdfAddBlank && editpdfAddBlank.checked);
  const _blankCount = (opts.addCount !== undefined) ? String(opts.addCount) : ((editpdfAddBlankCount && editpdfAddBlankCount.value) || '1');
  if (!opts.srcDoc && !fileObj){ msgEl.textContent = '请先选一个 PDF 文件'; return; }
  if (isHarmonyOS && (inWeChat || inQQ)){
    msgEl.textContent = '⚠️ 当前是鸿蒙系统的微信 / QQ 内置浏览器，无法直接保存文件。\n请点右上角「···」→「在浏览器打开」（华为浏览器或 Chrome），重新打开本页后再点“生成新 PDF”即可下载。';
    return;
  }
  if (_ops.size === 0){ msgEl.textContent = '⚠️ 请至少选择一种处理方式（增加 / 删减 / 替换）。'; return; }

  btnEl.disabled = true;
  msgEl.textContent = '处理中…（PDF 越大越慢，请稍候）';
  try {
    const src = opts.srcDoc || await loadPdf(fileObj);
    const N = src.getPageCount();
    const out = await PDFDocument.create();

    // 原文件页面尺寸（以第 1 页为准），插入/替换页统一改为此尺寸
    const _fcb = visibleBoxOf(src.getPage(0));
    const refW = _fcb.width, refH = _fcb.height;
    // 生成一个输出页：页面尺寸 tW×tH，内部内容（源尺寸 srcW×srcH）等比缩放居中
    const makeItem = (emb, srcW, srcH, tW, tH) => {
      const scale = Math.min(tW / srcW, tH / srcH);
      const dW = srcW * scale, dH = srcH * scale;
      return { emb, pageW: tW, pageH: tH, drawW: dW, drawH: dH, drawX: (tW - dW) / 2, drawY: (tH - dH) / 2 };
    };

    // ---- 删减 ----
    const delSet = new Set();
    if (_ops.has('del')){
      const raw = _delRaw.trim();
      if (!raw){ msgEl.textContent = '⚠️ 已选「删减」，请填写要删减的页码（多个用逗号分隔（英文逗号或中文逗号「，」均可））。'; btnEl.disabled=false; return; }
      for (const tok of raw.split(/[,，]/)){
        // FIX(2026-12-14): 「9-12」这种区间以前被 parseInt 静默读成 9，只删 1 页却没有任何提示。
        // 宁可直接拦下，也不要悄悄少删。
        if (/[-~—]/.test(tok)){ msgEl.textContent = '⚠️ 不支持区间写法「' + tok.trim() + '」，请逐个列：例如 9,10,11,12。'; btnEl.disabled=false; return; }
        const p = parseInt(tok.trim(), 10);
        if (!Number.isInteger(p) || p < 1 || p > N){ msgEl.textContent = '⚠️ 删减页码无效：「' + tok + '」应为 1 ~ ' + N + ' 的正整数。'; btnEl.disabled=false; return; }
        delSet.add(p);
      }
    }

    // ---- 替换（上传单页 PDF，替换列出的每一页）----
    let repItem = null;            // { emb, pageW, pageH, drawW, drawH, drawX, drawY }
    const repTargets = [];
    if (_ops.has('rep')){
      const raw = editpdfRepPages.value.trim();
      if (!raw){ msgEl.textContent = '⚠️ 已选「替换」，请填写要替换的页码（多个用逗号分隔（英文逗号或中文逗号「，」均可））。'; btnEl.disabled=false; return; }
      if (!editpdfRepFileObj){ msgEl.textContent = '⚠️ 已选「替换」，请上传替换用的单页 PDF。'; btnEl.disabled=false; return; }
      const repSrc = await loadPdf(editpdfRepFileObj);
      if (repSrc.getPageCount() !== 1){ msgEl.textContent = '⚠️ 替换用的 PDF 必须是单页，当前为 ' + repSrc.getPageCount() + ' 页。'; btnEl.disabled=false; return; }
      const repPg = repSrc.getPage(0);
      const repCb = visibleBoxOf(repPg);
      repItem = makeItem(await safeEmbedPage(out, repSrc, repPg), repCb.width, repCb.height, refW, refH);
      for (const tok of raw.split(/[,，]/)){
        const p = parseInt(tok.trim(), 10);
        if (!Number.isInteger(p) || p < 1 || p > N){ msgEl.textContent = '⚠️ 替换页码无效：「' + tok + '」应为 1 ~ ' + N + ' 的正整数。'; btnEl.disabled=false; return; }
        if (delSet.has(p)){ msgEl.textContent = '⚠️ 第 ' + p + ' 页同时被设为删减与替换，请去掉其一（以删减为准）。'; btnEl.disabled=false; return; }
        repTargets.push(p);
      }
    }
    const repSet = new Set(repTargets);

    // ---- 增加（上传 PDF 可多页 / 或插入空白页，插入到原文件指定页之后）----
    let addPages = null;           // { pos, pages:[{emb,cb}...] }
    let addBlank = 0;              // 本次插入的空白页数
    if (_ops.has('add')){
      const pos = parseInt(_addAtRaw.trim(), 10);
      if (!Number.isInteger(pos) || pos < 0 || pos > N){ msgEl.textContent = '⚠️ 插入位置无效：「' + _addAtRaw + '」应为 0 ~ ' + N + '（0 = 插到最前，k = 插到第 k 页之后）。'; btnEl.disabled=false; return; }
      const pages = [];
      if (_blankOn){
        // 二选一：插入空白页（尺寸 = 原文件第 1 页，无内容）
        const n = parseInt(_blankCount, 10);
        if (!Number.isInteger(n) || n < 1){ msgEl.textContent = '⚠️ 已选「增加空白 PDF」，空白页数应为 ≥ 1 的整数。'; btnEl.disabled=false; return; }
        for (let i = 0; i < n; i++) pages.push(makeItem(null, refW, refH, refW, refH));
        addBlank = n;
      } else {
        if (!_addFileObj){ msgEl.textContent = '⚠️ 已选「增加」，请上传要插入的 PDF，或勾选「增加空白 PDF」。'; btnEl.disabled=false; return; }
        const addSrc = await loadPdf(_addFileObj);
        for (let i = 0; i < addSrc.getPageCount(); i++){
          const pg = addSrc.getPage(i);
          const cb = visibleBoxOf(pg);
          pages.push(makeItem(await safeEmbedPage(out, addSrc, pg), cb.width, cb.height, refW, refH));
        }
      }
      addPages = { pos, pages };
    }

    // FIX(2026-12-14): 逐页 embedPage 每次都新建一个资源拷贝器，同一张图片会被按页重复复制。
    // 实测：124 页共享 62 张图的文档，逐页嵌入后 164.7 MB → 327.8 MB（正好 2 倍）；
    // 改成一次性 embedPages()（pdf-lib 内部共用同一个 copier），同一张图只复制一次 → 1x。
    const keepIdx = [];
    for (let i = 1; i <= N; i++){
      if (delSet.has(i) || repSet.has(i)) continue;      // 删掉/替换的页不用嵌入
      keepIdx.push(i - 1);
    }
    // 批量嵌入前给缺 /Contents 的页补空流（safeEmbedPage 里原本有这道保护，批量路径要自己补），
    // 否则 pdf-lib 会抛 "Can't embed page with missing Contents"。
    keepIdx.forEach(k => {
      const pg = src.getPage(k);
      if (!pg.node.Contents()) pg.node.set(PDFName.of('Contents'), src.context.stream(''));
    });
    const keepBoxes = keepIdx.map(k => {
      const cb = visibleBoxOf(src.getPage(k));
      return { left: cb.x, bottom: cb.y, right: cb.x + cb.width, top: cb.y + cb.height };
    });
    const keepEmbs = keepIdx.length
      ? await out.embedPages(keepIdx.map(k => src.getPage(k)), keepBoxes, keepBoxes.map(b => embedMatrixFor(b)))
      : [];
    const embOf = new Map();
    keepIdx.forEach((k, j) => embOf.set(k, keepEmbs[j]));

    // ---- 按原始页码顺序组装最终页序列 ----
    const outItems = [];
    const adds = addPages ? [addPages] : [];
    adds.sort((a, b) => a.pos - b.pos);
    let ap = 0;
    const flush = (arr) => { for (const it of arr) outItems.push(it); };
    while (ap < adds.length && adds[ap].pos === 0){ flush(adds[ap].pages); ap++; }       // 插到最前
    for (let i = 1; i <= N; i++){
      while (ap < adds.length && adds[ap].pos === i - 1){ flush(adds[ap].pages); ap++; } // 第 i-1 页之后
      if (delSet.has(i)) continue;                       // 删减
      if (repSet.has(i)){ outItems.push(repItem); continue; } // 替换（已统一为原文件尺寸）
      const pg = src.getPage(i - 1);                    // 原页（保持自身尺寸）
      const cb = visibleBoxOf(pg);
      outItems.push(makeItem(embOf.get(i - 1), cb.width, cb.height, cb.width, cb.height));
    }
    while (ap < adds.length){ flush(adds[ap].pages); ap++; }   // 插到最后（pos >= N）

    // ---- 输出：原页保持自身尺寸；插入 / 替换页已统一为原文件尺寸，内容等比居中；空白页不画内容 ----
    for (const it of outItems){
      const np = out.addPage([it.pageW, it.pageH]);
      if (it.emb) np.drawPage(it.emb, { x: it.drawX, y: it.drawY, width: it.drawW, height: it.drawH });
    }

    if (opts.chain){
      return { doc: out, meta: { pages: outItems.length, srcPages: N, added: addPages ? addPages.pages.length : 0,
        blank: addBlank, deleted: delSet.size, replaced: repTargets.length } };
    }
    await finalizeDoc(out, '增删PDF_' + fileObj.name);

    const toMM = v => Math.round(v / 2.834645669);
    const added = addPages ? addPages.pages.length : 0;
    const addNote = addBlank > 0
      ? (addBlank === added ? '（全部为空白页）' : '（其中空白 ' + addBlank + ' 页）')
      : '';
    let tip = '✅ 已完成（原 ' + N + ' 页 → 现 ' + outItems.length + ' 页）。\n· 增加 ' + added + ' 页' + addNote + '\n· 删减 ' + delSet.size + ' 页\n· 替换 ' + repTargets.length + ' 页';
    if (added - addBlank > 0 || repTargets.length > 0){
      tip += '\n· 插入 / 替换的页面已统一缩放为原文件页面尺寸（' + toMM(refW) + '×' + toMM(refH) + ' mm，内容等比居中不变形）';
    }
    if (addBlank > 0){
      tip += '\n· 空白页尺寸与原文件一致（' + toMM(refW) + '×' + toMM(refH) + ' mm）';
    }
    tip += '\n开始下载。';
    msgEl.textContent = tip + ecSuffix();
  } catch (e) {
    msgEl.textContent = '出错了：' + e;
  } finally {
    btnEl.disabled = false;
  }
}

// 折页复原：把折页拼版后的 PDF 反向拆回原始单页顺序。
// 折页工具输出：每一页 = 一张纸的一个面，横向并排 2 个原始页（左 = 配对里的 L，右 = R）。
// 复原 = 取出每页左/右半，按 pairsFor(mode, 2×张数) 的同一张配对表回填到原始页号。
// 折页复原：把「折页拼版后的 PDF」反向拆回原始单页顺序。
// opts（可选）：链条模式传入 { srcDoc, foldType, chain:true }；不传时行为与原来完全一致。
async function unfoldGenerate(opts){
  opts = opts || {};
  const src = opts.srcDoc || await loadPdf(fileObj);
  if (!src){ msgEl.textContent = '请先选一个 PDF 文件'; return; }
  const S = src.getPageCount();
  if (!S){ msgEl.textContent = '这个 PDF 没有可处理的页面'; return; }
  const mode = opts.foldType ||
    (['fold4', 'whole', 'side'].indexOf(unfoldMode) >= 0 ? unfoldMode : 'fold');
  const total = S * 2;
  const pairs = pairsFor(mode, total);

  // 以第一页推算「原始单页」尺寸（折页版是横版页 → 左右各半）
  const p0 = src.getPage(0);
  const cb0 = visibleBoxOf(p0);
  const rot0 = p0.getRotation().angle;
  const swp0 = (rot0 === 90 || rot0 === 270);
  const viewW = swp0 ? cb0.height : cb0.width;
  const viewH = swp0 ? cb0.width  : cb0.height;
  let warn = '';
  if (viewW <= viewH * 1.02){
    warn = '\n⚠️ 这份 PDF 的页面看起来是竖版（折页版通常为横版、2 个原始页并排）。仍已尝试还原，请核对结果。';
  }
  if (mode === 'whole' && total % 4 !== 0){
    warn += '\n⚠️ 还原后共 ' + total + ' 页，不是 4 的倍数（整体对折每张纸 4 页）；末页可能重复或错位，请核对输出。';
  }
  if (mode === 'side'){
    warn += '\n提示：按每页正中竖线切开，左右页之间的中缝阴影/装订线不会被修掉（那属于原扫描内容）。';
  }
  const W = viewW / 2;   // 原始单页宽
  const H = viewH;       // 原始单页高

  const out = await PDFDocument.create();
  const slots = new Array(total + 1).fill(null);   // 1-based；{ emb, half }，缺位留空
  for (let j = 1; j <= S; j++){
    const pg = src.getPage(j - 1);
    const cb = visibleBoxOf(pg);
    const rot = pg.getRotation().angle;
    const bm = bakeMatrix(rot, cb.width, cb.height);
    // FIX(2026-12-14): 以前是「左半嵌一次、右半再嵌一次」，pdf-lib 每次 embedPage 都会把
    // Resources 里的图片流复制一份 —— 同一张图被复制两次，体积直接翻倍
    // （实测 62 页 164.7 MB 的书复原后 325 MB；小样本 12.84 MB → 25.69 MB）。
    // 现在整页只嵌一次，左右两页共用同一个 XObject：左半 x=0、右半 x=-W，
    // 再用页面级 clip 把溢出的一半裁掉。视觉一致，体积不变（12.84 MB 仍是 12.84 MB）。
    // 附带好处：emb 已经把 /Rotate 烘焙进矩阵，坐标系就是「视图坐标」，
    // 不再需要按 90/180/270 分别算左半右半落在未旋转坐标的哪个区间。
    const emb = await safeEmbedPage(out, src, pg, bm);
    const pr = pairs[j - 1];
    if (pr){
      if (pr[0] >= 1 && pr[0] <= total) slots[pr[0]] = { emb: emb, half: 0 };
      if (pr[1] >= 1 && pr[1] <= total) slots[pr[1]] = { emb: emb, half: 1 };
    }
  }
  for (let i = 1; i <= total; i++){
    const page = out.addPage([W, H]);
    const it = slots[i];
    if (!it) continue;
    clipPageRect(page, W, H);
    page.drawPage(it.emb, { x: it.half ? -W : 0, y: 0, width: viewW, height: viewH });
    page.pushOperators(PDFLib.popGraphicsState());
  }

  if (opts.chain){
    // 链条模式：只返回文档，不下载、不写提示条
    return { doc: out, meta: { pages: total, warn: warn } };
  }
  const base = fileObj.name.replace(/\.pdf$/i, '');
  await finalizeDoc(out, base + '_复原.pdf');
  msgEl.textContent = (mode === 'side'
    ? '✅ 已拆开：' + S + ' 张双页 → ' + total + ' 个单页，开始下载。'
    : '✅ 已还原：' + S + ' 张折页 → ' + total + ' 个原始页，开始下载。') + warn + ecSuffix();
}

// 假装护眼：把每页底色统一叠成指定纸色（Multiply 正片叠底）。
// 原理：白 × 纸色 = 纸色，黑字 × 纸色 ≈ 黑字；文字/矢量/图片都不改动，
// 只在整个页面上追加一层叠印矩形，所以对「文字版」与「图片/扫描版」PDF 都有效。
// —— 现在它既是“叠加图层”（可被拼版/页面工具叠加），也可勾选“仅护眼”单独导出染色版。

// 可叠加护眼的主工具范围（拼版折书 + 页面工具；书皮不在内）
const EC_STACKABLE = new Set(['fold','booklet','fold4','fold6','extract','a4tob5','edgeplace','editpdf','unfold','pagenum','justify']);

// 核心：给任意 PDFDocument 的每一页追加一层 Multiply 护眼叠印矩形（原地修改 doc）。
async function applyEyecareToDoc(doc, hex){
  const hv = (hex || '#f7f2e8').replace('#','');
  const cr = parseInt(hv.slice(0,2),16)/255, cg = parseInt(hv.slice(2,4),16)/255, cb = parseInt(hv.slice(4,6),16)/255;
  // 全文档共用一个 ExtGState（BM=Multiply），避免每页重复对象
  const gs = doc.context.obj({});
  gs.set(PDFName.of('Type'), PDFName.of('ExtGState'));
  gs.set(PDFName.of('BM'), PDFName.of('Multiply'));
  gs.set(PDFName.of('ca'), doc.context.obj(1));
  gs.set(PDFName.of('CA'), doc.context.obj(1));
  const gsRef = doc.context.register(gs);

  for (const page of doc.getPages()){
    const mb = page.getMediaBox();
    // ★ 必须先用 normalizedEntries()（内部调 normalize()）：
    //   1) 把源内容整体包进 q…Q —— 内容流是“拼接解析”的，图形状态跨流延续；
    //      有些 PDF（如电子发票）在内容流顶层就设了 cm 且没有 q/Q 包住，
    //      不包起来的话，追加的矩形会被残留 CTM 一起变换 → 只盖住一部分。
    //   2) 补齐“继承自父节点 / 完全缺失”的 Resources（空白页常没有自己的 /Resources → undefined 抛异常）。
    const res = page.node.normalizedEntries().Resources;
    let eg = res.lookup(PDFName.of('ExtGState'), PDFDict);
    if (!eg){ eg = doc.context.obj({}); res.set(PDFName.of('ExtGState'), doc.context.register(eg)); }
    eg.set(PDFName.of('MO'), gsRef);
    // 盖住整个 MediaBox（比 CropBox 大，保证可见区全覆盖；矩形随页面一起旋转）
    const cs = 'q\n/MO gs\n' + cr.toFixed(4) + ' ' + cg.toFixed(4) + ' ' + cb.toFixed(4) + ' rg\n'
             + mb.x.toFixed(3) + ' ' + mb.y.toFixed(3) + ' ' + mb.width.toFixed(3) + ' ' + mb.height.toFixed(3) + ' re f\nQ\n';
    const ref = doc.context.register(doc.context.flateStream(cs));
    const cur = page.node.get(PDFName.of('Contents'));
    const list = [];
    if (cur){
      const resolved = (cur instanceof PDFRef) ? doc.context.lookup(cur) : cur;
      if (resolved instanceof PDFArray) list.push(...resolved.asArray());
      else list.push(cur);
    }
    list.push(ref);
    page.node.set(PDFName.of('Contents'), doc.context.obj(list));
  }
}

// 标记页码：给源 PDF 指定页码范围逐页加页码（底部居中 / 页角奇右偶左）
// opts（可选）：链条模式传入 { srcDoc, from, to, pos:'center'|'corner', chain:true }
async function pagenumGenerate(opts){
  opts = opts || {};
  if (!opts.srcDoc && !fileObj){ msgEl.textContent = '请先选一个 PDF 文件'; return; }
  if (isHarmonyOS && (inWeChat || inQQ)){
    msgEl.textContent = '⚠️ 当前是鸿蒙系统的微信 / QQ 内置浏览器，无法直接保存文件。\n请点右上角「···」→「在浏览器打开」（华为浏览器或 Chrome），重新打开本页后再点“生成新 PDF”即可下载。';
    return;
  }
  const s = Number.isInteger(opts.from) ? opts.from : parseInt(pnStartEl.value, 10);
  const e = Number.isInteger(opts.to) ? opts.to : parseInt(pnEndEl.value, 10);
  if (!Number.isInteger(s) || !Number.isInteger(e) || s < 1 || e < s){
    msgEl.textContent = '⚠️ 请填写有效的起始 / 结束页码（起始 ≤ 结束，且都 ≥ 1）。';
    return;
  }
  btnEl.disabled = true;
  msgEl.textContent = '处理中…（PDF 越大越慢，请稍候）';
  try {
    const src = opts.srcDoc || await loadPdf(fileObj);
    const N = src.getPageCount();
    if (e > N){
      msgEl.textContent = '⚠️ 结束页码超出范围：文件共 ' + N + ' 页，最大可填 ' + N + '。';
      btnEl.disabled = false; return;
    }
    const out = await PDFDocument.create();
    const font = await out.embedFont(PDFLib.StandardFonts.Helvetica); // Arial 替身，字形一致
    const PT_PER_CM = 28.34645669;            // 1cm = 28.3465pt（1pt = 1/72 inch）
    const bottomMargin = 1.0 * PT_PER_CM;     // 距底边 1cm
    const sideMargin   = 1.0 * PT_PER_CM;     // 距外侧边 1cm
    const isCorner = ((opts.pos || pnPos) === 'corner');
    const size = isCorner ? 9 : 8;            // 页角 9pt / 居中 8pt
    const color = rgb(0, 0, 0);
    let marked = 0;
    for (let i = 0; i < N; i++){
      const pg = src.getPage(i);
      const cb = visibleBoxOf(pg);
      const rot = pg.getRotation().angle;
      const swp = (rot === 90 || rot === 270);
      const pw = swp ? cb.height : cb.width;   // 旋转后视觉宽
      const ph = swp ? cb.width : cb.height;   // 旋转后视觉高
      const bm = bakeMatrix(rot, cb.width, cb.height);
      const emb = await safeEmbedPage(out, src, pg, bm);
      const np = out.addPage([pw, ph]);
      np.drawPage(emb, { x:0, y:0, width: pw, height: ph });
      const pgNo = i + 1;                      // 源 PDF 真实页码
      if (pgNo >= s && pgNo <= e){
        const text = String(pgNo - s + 1);     // 从开始页起自增：第 s 页显示 1
        const tw = font.widthOfTextAtSize(text, size);
        let x;
        if (isCorner){
          // 奇数页右下、偶数页左下（按“原 PDF 页码”奇偶判定，不是后期标记的页码）
          x = (pgNo % 2 === 1) ? (pw - sideMargin - tw) : sideMargin;
        } else {
          x = pw / 2 - tw / 2;                 // 底部居中
        }
        np.drawText(text, { x, y: bottomMargin, size, font, color });
        marked++;
      }
    }
    if (opts.chain) return { doc: out, meta: { pages: N, marked: marked, from: s, to: e } };
    await finalizeDoc(out, 'pagenum_' + fileObj.name);
    msgEl.textContent = '✅ 已在第 ' + s + '–' + e + ' 页底部添加页码（共 ' + marked + ' 页标记，页码从 1 自增：第 ' + s + ' 页显示 1），开始下载。' + ecSuffix();
  } catch (err) {
    msgEl.textContent = '出错了：' + err;
  } finally {
    btnEl.disabled = false;
    afterGen();
  }
}

// 护眼文件名后缀：按所选底色区分
function ecFileSuffix(hex){
  const v = (hex || '').toLowerCase().replace('#','');
  if (v === 'f9f3e5') return '_米白护眼';
  if (v === 'f7eed6') return '_课本护眼';
  if (v === 'f7f2e8') return '_浅米护眼';
  if (v === 'f5f2eb') return '_浅护眼';
  return '_自选护眼';
}

// 生成收尾：若勾选“叠加护眼色”且当前主工具可叠加，先在输出文档上叠印护眼，再保存下载。
// 序列化 + （可选）叠护眼：只产出字节，不碰下载 —— 链条模式要靠这个只算不存
async function saveDoc(out, baseName){
  let name = baseName;
  if (ecOverlayChk && ecOverlayChk.checked){
    await applyEyecareToDoc(out, eyecareColorEl && eyecareColorEl.value);
    name = baseName.replace(/\.pdf$/i, ecFileSuffix(eyecareColorEl && eyecareColorEl.value) + '.pdf');
  }
  const outBytes = await out.save({ objectsPerTick: 500 });
  return { bytes: outBytes, name: name };
}

// 只触发下载，不做别的
function downloadPdf(bytes, name){
  doDownload(new Blob([bytes], { type:'application/pdf' }), name);
}

// 单工具模式的出口：序列化 + 下载，返回最终文件名（行为与拆分前完全一致）
async function finalizeDoc(out, baseName){
  const r = await saveDoc(out, baseName);
  downloadPdf(r.bytes, r.name);
  return r.name;
}

// 成功提示后缀：叠加护眼时附一句说明
function ecSuffix(){
  if (ecOverlayChk && ecOverlayChk.checked){
    const v = (eyecareColorEl && eyecareColorEl.value || '#f7f2e8').toLowerCase().replace('#','');
    const label = ({ f9f3e5:'米白护眼', f7eed6:'课本护眼', f7f2e8:'浅米护眼', f5f2eb:'浅护眼' })[v] || '自选护眼';
    return '\n🌿 已叠加' + label + '（#' + v.toUpperCase() + '）。';
  }
  return '';
}

// 假装护眼（独立工具）：不改版式，把源 PDF 每页底色叠成护眼色后 1:1 导出染色版。
async function eyecareGenerate(){
  if (!fileObj){ msgEl.textContent = '请先选一个 PDF 文件'; return; }
  // 复用已解析的缓存文档，省掉一次完整 PDF 解析（大文件可省数百毫秒）。
  // 护眼会就地改写该文档，保存后立即清缓存，避免污染后续工具。
  const src = await loadPdf(fileObj, false);
  const pages = src.getPages();
  if (!pages.length){ msgEl.textContent = '这个 PDF 没有可处理的页面'; return; }
  await applyEyecareToDoc(src, eyecareColorEl && eyecareColorEl.value);
  const outBytes = await src.save({ objectsPerTick: 500 });
  dropSrcCache();
  const blob = new Blob([outBytes], { type:'application/pdf' });
  const base = fileObj.name.replace(/\.pdf$/i, '');
  doDownload(blob, base + ecFileSuffix(eyecareColorEl && eyecareColorEl.value) + '.pdf');
  msgEl.textContent = '✅ 已完成：' + pages.length + ' 页底色叠成护眼色，开始下载（仅染色，版式不变）。';
}

// 文字左对齐：逐页读取内容流 → 统一词距 → 写回 → 保存
// 文字左对齐：把两端对齐改成左对齐 + 统一词距（就地改写内容流）。
// opts（可选）：链条模式传入 { srcDoc, tight: 5|8|12|20, chain:true }
// 注意：这个工具是「就地改写」，会直接改传进来的 doc —— 链条里上一步的文档到这里就不再需要了。
async function justifyGenerate(opts){
  opts = opts || {};
  if (!opts.srcDoc && !fileObj){ msgEl.textContent = '请先选一个 PDF 文件'; return; }
  if (typeof JustifyCore === 'undefined'){ msgEl.textContent = '修正模块未能加载，请刷新页面重试。'; return; }
  // 复用缓存文档省一次解析；本函数会就地改写内容流，保存后清缓存（见函数末尾）
  const src = opts.srcDoc || await loadPdf(fileObj, false);
  const tight = Number.isInteger(opts.tight) ? opts.tight : justifyPct;
  const N = src.getPageCount();
  if (!N){ msgEl.textContent = '这个 PDF 没有可处理的页面'; return; }

  // 1) 读取每页内容流（decode → latin1 字符串）
  const streams = [], refs = [];
  for (let i = 0; i < N; i++){
    const c = src.getPage(i).node.get(PDFName.of('Contents'));
    if (!c){ streams.push(''); refs.push(null); continue; }
    const ref = (c instanceof PDFArray) ? c.get(0) : c;
    let str = '';
    try {
      const st = src.context.lookup(ref);
      if (st){
        const bytes = PDFLib.decodePDFRawStream(st).decode();
        for (let j = 0; j < bytes.length; j++) str += String.fromCharCode(bytes[j]);
      }
    } catch(e){ str = ''; }
    streams.push(str); refs.push(ref);
  }

  // 2) 统计 + 改写
  const res = JustifyCore.justifyStreams(streams, tight);
  const changed = res.streams.filter((s, i) => s !== streams[i]).length;
  if (!changed){
    msgEl.textContent = '未检测到两端对齐排版：这个 PDF 可能已经是左对齐，或不是逐字符定位的文本版（扫描图片版不适用）。未做改动。';
    return;
  }

  // 3) 写回内容流
  // 压缩策略：手机端用明文（161 次串行 await CompressionStream 会让出主线程上百次，
  // 在 iOS 上配合地址栏 resize 会造成闪屏）；桌面端并发压缩，只让出一次主线程。
  const isCoarse = !!(window.matchMedia && window.matchMedia('(pointer:coarse)').matches);
  const useFlate = (typeof CompressionStream === 'function') && !isCoarse;
  const targets = [];
  for (let i = 0; i < N; i++){
    if (!refs[i] || res.streams[i] === streams[i]) continue;
    const st = src.context.lookup(refs[i]);
    if (!st) continue;
    const raw = res.streams[i];
    const bytes = new Uint8Array(raw.length);
    for (let j = 0; j < raw.length; j++) bytes[j] = raw.charCodeAt(j) & 0xff;
    targets.push({ i, st, bytes });
  }
  // 并发压缩：一次 Promise.all，只让出一次主线程
  if (useFlate){
    await Promise.all(targets.map(async t => {
      try {
        const cs = new CompressionStream('deflate');
        const w = cs.writable.getWriter();
        w.write(t.bytes); w.close();
        t.payload = new Uint8Array(await new Response(cs.readable).arrayBuffer());
      } catch(e){ t.payload = t.bytes; }
    }));
  }
  for (const t of targets){
    const oldDict = t.st.dict;
    const payload = t.payload || t.bytes;
    const dict = PDFDict.withContext(src.context);
    if (oldDict && oldDict.entries){
      for (const [k, v] of oldDict.entries()){
        const key = String(k);
        if (key !== 'Length' && key !== 'Filter') dict.set(PDFName.of(key), v);
      }
    }
    if (useFlate && payload !== t.bytes) dict.set(PDFName.of('Filter'), PDFName.of('FlateDecode'));
    const ns = PDFRawStream.of(dict, payload);
    src.context.assign(refs[t.i], ns);
  }

  // 4) 链条模式：不保存、不下载，直接把就地改写后的文档交出去
  dropSrcCache();  // 源文档内容流已被就地改写，丢弃缓存（链条持有的 doc 仍有效）
  if (opts.chain) return { doc: src, meta: { pages: N, changed: changed, spaces: res.stats.spaces } };

  // 5) 单工具模式：保存 + 下载
  const outBytes = await src.save({ objectsPerTick: 500 });
  const blob = new Blob([outBytes], { type:'application/pdf' });
  const base = fileObj.name.replace(/\.pdf$/i, '');
  doDownload(blob, base + '_左对齐词距统一.pdf');
  msgEl.textContent = '✅ 已修正 ' + changed + ' 页：两端对齐 → 左对齐，词距统一（p' + tight + '，共 '
    + res.stats.spaces + ' 处空格）。段落缩进与首字下沉保留，开始下载。';
}

// 拼版折书：一张一折 / 四张一折 / 六张一折 / 整体对折。
// opts（可选）：链条模式传入 { mode:'fold'|'fold4'|'fold6'|'booklet', split, srcDoc, name, chain:true }
// 说明：这段原本内联在 btnEl.onclick 里，是流程工具中唯一没有独立函数的；抽出来供两种模式共用。
async function foldGenerate(opts){
  opts = opts || {};
  const mode = opts.mode || current;
  btnEl.disabled = true;
  msgEl.textContent = '处理中…（PDF 越大越慢，请稍候）';
  try {
    const src = opts.srcDoc || await loadPdf(fileObj);
    const N = src.getPageCount();
    const out = await PDFDocument.create();
    const splitSpreadsEl = document.getElementById('splitSpreads');
    const doSplit = (opts.split === undefined) ? !!(splitSpreadsEl && splitSpreadsEl.checked) : !!opts.split;
    const firstRot = src.getPage(0).getRotation().angle;
    const firstCb = visibleBoxOf(src.getPage(0));
    // 以第一页“旋转后”尺寸作为整版基准（拼版假定同方向；90/270 需交换宽高）
    const swap = (firstRot === 90 || firstRot === 270);
    const firstW = swap ? firstCb.height : firstCb.width;
    const firstH = swap ? firstCb.width : firstCb.height;
    // SPLIT(2026-10-05): 跨页版 PDF 支持——横版页（旋转后 W > H，即左右两书页拼成的跨页）
    // 自动按中线拆成左右两页；竖版页保持整页。基准尺寸按“书页”（拆分后的半页）计。
    const firstIsSpread = doSplit && (firstW > firstH * 1.01);
    const W = firstIsSpread ? firstW / 2 : firstW;
    const H = firstH;

    // 逐页独立嵌入，并把源页 /Rotate 烘焙进 XObject Matrix，避免拼版后上下/左右颠倒。
    // 横版跨页页拆成左右两个嵌入，保持阅读顺序（左半先、右半后）。
    const plan = [];   // { pg, bbox, bm } —— 先收集，最后一次性批量嵌入
    let spreadCnt = 0, singleCnt = 0;
    for (let i = 0; i < N; i++) {
      const pg = src.getPage(i);
      const cb = visibleBoxOf(pg);
      const rot = pg.getRotation().angle;
      const swp = (rot === 90 || rot === 270);
      const pw = swp ? cb.height : cb.width;   // 旋转后视觉宽
      const ph = swp ? cb.width : cb.height;   // 旋转后视觉高
      const bm = bakeMatrix(rot, cb.width, cb.height);
      if (doSplit && pw > ph * 1.01) {
        // 视图空间的左/右半 → 未旋转 CropBox 局部坐标区间
        const w = cb.width, h = cb.height;
        let Lr, Rr;
        if (rot === 90){       // 视图左半 = 页面上半
          Lr = { x0: 0,   y0: h/2, x1: w,     y1: h   }; Rr = { x0: 0, y0: 0,   x1: w,     y1: h/2 };
        } else if (rot === 180){ // 视图左半 = 页面右半
          Lr = { x0: w/2, y0: 0,   x1: w,     y1: h   }; Rr = { x0: 0, y0: 0,   x1: w/2,   y1: h   };
        } else if (rot === 270){ // 视图左半 = 页面下半
          Lr = { x0: 0,   y0: 0,   x1: w,     y1: h/2 }; Rr = { x0: 0, y0: h/2, x1: w,     y1: h   };
        } else {               // rot 0
          Lr = { x0: 0,   y0: 0,   x1: w/2,   y1: h   }; Rr = { x0: w/2, y0: 0, x1: w,     y1: h   };
        }
        const bb = r => ({ left: cb.x + r.x0, bottom: cb.y + r.y0, right: cb.x + r.x1, top: cb.y + r.y1 });
        plan.push({ pg: pg, bbox: bb(Lr), bm: bm });
        plan.push({ pg: pg, bbox: bb(Rr), bm: bm });
        spreadCnt++;
      } else {
        plan.push({ pg: pg, bbox: undefined, bm: bm });
        singleCnt++;
      }
    }
    // FIX(2026-12-14): 原来是逐页 embedPage —— 每调用一次都新建资源拷贝器，
    // 同一张图会被按页重复复制（124 页共享 62 图 → 体积翻倍）。
    // 改成一次性 embedPages()：pdf-lib 内部共用一个 copier，同一张图只复制一次。
    for (const it of plan){
      if (!it.pg.node.Contents()) it.pg.node.set(PDFName.of('Contents'), src.context.stream(''));
      if (!it.bbox){                                   // 整页：bbox = 可见区
        const cb = visibleBoxOf(it.pg);
        it.bbox = { left: cb.x, bottom: cb.y, right: cb.x + cb.width, top: cb.y + cb.height };
      }
    }
    const emb = await out.embedPages(
      plan.map(x => x.pg), plan.map(x => x.bbox), plan.map(x => embedMatrixFor(x.bbox, x.bm)));
    const U = emb.length;                          // “书页”总数（跨页已拆开）
    const total = Math.ceil(U / 4) * 4;            // 向上取到 4 的倍数（多出的位置留空）

    for (const [L, R] of pairsFor(mode, total)) {
      const page = out.addPage([2 * W, H]);
      if (L - 1 < U) page.drawPage(emb[L - 1], { x: 0, y: 0, width: W, height: H });
      if (R - 1 < U) page.drawPage(emb[R - 1], { x: W, y: 0, width: W, height: H });
    }

    if (opts.chain) return { doc: out, meta: { bookPages: U, outPages: total / 2, sheets: total / 4, spreadCnt: spreadCnt, singleCnt: singleCnt } };
    await finalizeDoc(out, (mode === 'booklet' ? 'booklet_' : mode === 'fold4' ? 'fold4_' : mode === 'fold6' ? 'fold6_' : 'fold_') + (opts.name || fileObj.name));
    const splitNote = spreadCnt > 0
      ? '\n📖 跨页版已自动拆分：' + spreadCnt + ' 个横版跨页 → ' + (spreadCnt * 2) + ' 个书页 + ' + singleCnt + ' 个整页 = 共 ' + U + ' 页书（每张输出页 = 2 个书页）。'
      : '';
    msgEl.textContent = `✅ 已生成（${U} 页书 → ${total / 2} 张跨页，双面打印 = ${total / 4} 张纸）。${splitNote}\n开始下载，双面打印后对折即可。` + ecSuffix();
  } catch (e) {
    msgEl.textContent = '出错了：' + e;
  } finally {
    btnEl.disabled = false;
    afterGen();
  }
}

btnEl.onclick = async () => {
  // 仅鸿蒙系统的微信/QQ 内置浏览器拦截下载，避免“暂无可用打开方式”死路；其他系统照常
  if (isHarmonyOS && (inWeChat || inQQ)){
    msgEl.textContent = '⚠️ 当前是鸿蒙系统的微信 / QQ 内置浏览器，无法直接保存文件。\n请点右上角「···」→「在浏览器打开」（华为浏览器或 Chrome），重新打开本页后再点“生成新 PDF”即可下载。';
    return;
  }
  genState = 'busy'; updateStepper();
  msgEl.textContent = '处理中…（PDF 越大越慢，请稍候，勿关闭页面）';
  // 整段分发都包进 try/catch：否则某个模式在 try 之外抛错会变成「未捕获的 promise 拒绝」，
  // 页面不留任何提示、永远停在“处理中…”，用户看到的就是「卡住、没反应」。
  try {
  if (current === 'editpdf'){ await editpdfGenerate(); afterGen(); return; }
  if (current === 'extract'){ await extractGenerate(); afterGen(); return; }
  if (current === 'cover'){ await coverGenerate(); afterGen(); return; }
  if (current === 'a4tob5'){ await a4tob5Generate(); afterGen(); return; }
  if (current === 'edgeplace'){ await edgeplaceGenerate(); afterGen(); return; }
  if (current === 'eyecare'){ await eyecareGenerate(); afterGen(); return; }
  if (current === 'unfold'){ await unfoldGenerate(); afterGen(); return; }
  if (current === 'pagenum'){ await pagenumGenerate(); afterGen(); return; }
  if (current === 'justify'){ await justifyGenerate(); afterGen(); return; }
  if (current === 'fold' || current === 'fold4' || current === 'fold6' || current === 'booklet'){
    if (!fileObj){ msgEl.textContent = '请先选一个 PDF 文件'; genState = 'idle'; updateStepper(); return; }
    await foldGenerate({});
    return;
  }
  } catch (e) {
    // 兜底：任何模式（含护眼/折页复原）在 try 外抛错都给出可见提示，避免静默卡死
    msgEl.textContent = '出错了：' + e;
    genState = 'idle'; updateStepper();
    btnEl.disabled = false;
  }
};

// ===== 顶部模式切换：单工具（现状）/ 组合工具（链条）=====
// 设计原则：这一层只负责「显隐 + 记住模式」，不碰任何工具逻辑。
// 单工具那套 DOM 原样保留在 #viewSingle 里，包一层不影响任何定位计算。
var appMode = 'single';
function setMode(m){
  appMode = (m === 'chain') ? 'chain' : 'single';
  const single = document.getElementById('viewSingle');
  const chain  = document.getElementById('viewChain');
  if (single) single.hidden = (appMode !== 'single');
  if (chain)  chain.hidden  = (appMode !== 'chain');
  Array.prototype.forEach.call(document.querySelectorAll('#modeTabs button'), b => {
    b.setAttribute('aria-pressed', b.dataset.mode === appMode ? 'true' : 'false');
  });
  // 切到组合工具时按需初始化（chain.js 提供了才调用，避免文件缺失时白屏）
  // 注意：本文件在 chain.js 之前加载，恢复「组合工具」时 chainEnter 还不存在（12-14 手机空白事故）。
  // 这里只在已定义时调；chain.js 自己会在加载完做一次自检，双保险。
  if (appMode === 'chain') {
    if (typeof window.chainEnter === 'function') window.chainEnter();
    else window.addEventListener('load', function () {
      if (window.chainEnter && document.getElementById('viewChain') && !document.getElementById('viewChain').hidden) window.chainEnter();
    });
  }
  if (typeof alignSteps === 'function') setTimeout(alignSteps, 30);
  try { localStorage.setItem('pdf-tools-mode', appMode); } catch (e) {}
}
(function initMode(){
  const tabs = document.getElementById('modeTabs');
  if (tabs) tabs.addEventListener('click', e => {
    const b = e.target.closest('button[data-mode]');
    if (b) setMode(b.dataset.mode);
  });
  let saved = 'single';
  try { saved = localStorage.getItem('pdf-tools-mode') || 'single'; } catch (e) {}
  setMode(saved);
})();

// chain.js 桥：fileObj / filePages 是 let 声明，不会挂到 window 上（function 声明才会）。
// 只给只读访问，避免链条那边另存一份，导致两边看到不同的文件。
window.ToolsBridge = {
  getFile: function(){ return fileObj; },
  getPages: function(){ return filePages; },
  load: function(f){ return loadPdf(f); }
};
