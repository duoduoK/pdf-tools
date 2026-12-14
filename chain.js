/**
 * 组合工具（加工链）：4 步固定顺序，每步限定工具，最多选 4 个，只有末端出一次 PDF。
 *
 * 依赖 main.js 暴露的全局函数（都是文件内的顶层 function 声明，天然挂在 window 上）：
 *   loadPdf / saveDoc / downloadPdf / dropSrcCache / pick / fileObj
 *   unfoldGenerate / justifyGenerate / editpdfGenerate / pagenumGenerate
 *   a4tob5Generate / edgeplaceGenerate / foldGenerate
 *
 * 那些函数都支持「链条模式」：传 { srcDoc, ..., chain:true } 就只返回 { doc, meta }，不下载。
 * 这里不做二次实现，全部复用单工具的处理代码。
 */
(function () {
  'use strict';

  var MAX_TOOLS = 4;
  var inited = false;

  // ---------- 配置：4 步 + 每步允许的工具 + 参数 ----------
  var STEPS = [
    { id: 1, hint: '先还原页序、统一词距', tools: [
      { id: 'unfold', name: '折页复原', params: [
        { k: 'foldType', label: '原折页类型', type: 'seg',
          options: [['fold', '一张一折'], ['fold4', '四张一折'], ['whole', '整体对折'], ['side', '左右并排']],
          hint: '必须和这份 PDF 当初的折法一致，选错会还原成乱序' }
      ]},
      { id: 'justify', name: '文字左对齐', params: [
        { k: 'tight', label: '词距松紧', type: 'seg',
          options: [['5', '紧凑'], ['8', '略松'], ['12', '标准'], ['20', '宽松']] }
      ]}
    ]},
    { id: 2, hint: '先把页数定死，再打页码', tools: [
      { id: 'editpdf', name: '增删 PDF', custom: 'editpdf' },
      { id: 'pagenum', name: '标记页码', params: [
        { k: 'from', label: '起始页', type: 'text', width: 70 },
        { k: 'to', label: '结束页', type: 'text', width: 70, hint: '留空 = 到最后一页' },
        { k: 'pos', label: '标记位置', type: 'seg', options: [['center', '底部居中'], ['corner', '页角（奇右偶左）']] }
      ]}
    ]},
    { id: 3, hint: '只改纸张，不改页数', mutex: true, tools: [
      { id: 'a4tob5', name: 'A4 切小', params: [
        { k: 'inner', label: '内页尺寸', type: 'seg',
          options: [['small', '小B5'], ['large', '大B5'], ['a5', 'A5']] },
        { k: 'place', label: '放置方式', type: 'seg', options: [['center', '居中'], ['edge', '顶格左右交替']] },
        { k: 'k66', label: '', type: 'check', text: '66党放大（内页框预放大 1/0.9705）' }
      ]},
      { id: 'edgeplace', name: '靠边放放', params: [
        { k: 'base', label: '底页尺寸', type: 'seg', options: [['a4', 'A4'], ['b5', '大B5']] },
        { k: 'gutter', label: '装订边', type: 'text', ph: '0', width: 70,
          hint: 'mm，默认 0 = 铺满（内容最大）。填了会缩小内容：留白落在中缝侧，A4 内容留 10mm 即缩到 95.2%' }
      ]}
    ]},
    { id: 4, hint: '页序会被打乱拼到 A4', tools: [
      { id: 'fold', name: '一页一折', params: [{ k: 'split', label: '', type: 'check', text: '跨页版自动拆分' }] },
      { id: 'fold4', name: '四张一折', params: [{ k: 'split', label: '', type: 'check', text: '跨页版自动拆分' }] },
      { id: 'fold6', name: '六张一折', params: [{ k: 'split', label: '', type: 'check', text: '跨页版自动拆分' }] },
      { id: 'booklet', name: '整体对折', params: [{ k: 'split', label: '', type: 'check', text: '跨页版自动拆分' }] }
    ]}
  ];

  var state = {
    sel: { 1: [], 2: [], 3: [], 4: [] },
    ops: [],                      // 增删的执行顺序：完全按点击先后，默认都不选
    activeStep: 1,
    vals: {
      foldType: 'fold', tight: '12',
      del: '', addAt: '0', addSrc: 'blank', addCount: '1', addFile: null,
      from: '1', to: '', pos: 'center',
      inner: 'large', place: 'center', k66: false,
      base: 'a4', gutter: '0',
      split: true
    }
  };

  var SRC = { name: '', pages: 0, mb: 0 };

  // ---------- 小工具 ----------
  function el(tag, cls, html) {
    var d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }
  function on(stepId, toolId) { return state.sel[stepId].indexOf(toolId) >= 0; }
  function totalSel() {
    var n = 0;
    for (var k in state.sel) n += state.sel[k].length;
    return n;
  }
  function toolById(id) {
    for (var i = 0; i < STEPS.length; i++) {
      for (var j = 0; j < STEPS[i].tools.length; j++) {
        if (STEPS[i].tools[j].id === id) return STEPS[i].tools[j];
      }
    }
    return null;
  }
  function pickedNames(stepId) {
    var s = STEPS.filter(function (x) { return x.id === stepId; })[0];
    return s.tools.filter(function (t) { return on(stepId, t.id); }).map(function (t) { return t.name; });
  }
  function msg(t) {
    var box = document.getElementById('chainMsg');
    if (box) box.textContent = t || '';
  }
  function toast(t) {
    var box = document.getElementById('chainMsg');
    if (!box) return;
    box.textContent = t;
    box.style.color = '#a3541d';
    clearTimeout(box._t);
    box._t = setTimeout(function () { box.style.color = ''; }, 2600);
  }

  // ---------- 选工具 ----------
  function toggle(stepId, toolId) {
    var arr = state.sel[stepId], i = arr.indexOf(toolId);
    var step = STEPS.filter(function (s) { return s.id === stepId; })[0];
    var ti = toolById(toolId), tn = ti ? ti.name : toolId;
    if (i >= 0) { arr.splice(i, 1); state.activeStep = stepId; render(); return; }
    if (step.mutex && arr.length) {
      var dropped = arr.map(function (id) { var t = toolById(id); return t ? t.name : id; });
      arr.length = 0; arr.push(toolId); state.activeStep = stepId;
      render();
      toast('「' + dropped.join('、') + '」已换成「' + tn + '」—— 第 3 步两个工具只能选一个。');
      return;
    }
    if (totalSel() >= MAX_TOOLS) { toast('最多只能选 ' + MAX_TOOLS + ' 个工具（已选 ' + MAX_TOOLS + '）。先取消一个。'); return; }
    arr.push(toolId);
    state.activeStep = stepId;
    render();
  }

  // ---------- 预估（只用于界面提示，真正页数以执行为准） ----------
  function calc() {
    var pages = SRC.pages || 0;
    if (!pages) return { pages: 0, outPages: 0, sheets: null, sheet: '—', warn: [] };
    var warn = [];
    var p = parseInt(state.vals.to, 10);
    if (on(2, 'editpdf')) {
      var delN = (state.vals.del || '').split(/[,，\s]+/).filter(function (x) { return /^\d+(-\d+)?$/.test(x); }).length;
      var addN = 0;
      if (state.ops.indexOf('add') >= 0) {
        addN = state.vals.addSrc === 'blank' ? (parseInt(state.vals.addCount, 10) || 0) : 0;
        if (state.vals.addSrc === 'pdf' && !state.vals.addFile && state.ops.indexOf('add') >= 0)
          warn.push('「自定义 PDF」还没选要插入的那份文件，点「点击选择要插入的 PDF」补上。');
      }
      pages = Math.max(1, pages - delN + addN);
    }
    var sheet = '原尺寸';
    if (on(3, 'a4tob5') || on(3, 'edgeplace')) sheet = 'A4';
    var foldId = null;
    ['fold', 'fold4', 'fold6', 'booklet'].forEach(function (x) { if (on(4, x)) foldId = x; });
    // 拼版：总面数向上取到 4 的倍数；输出页 = 跨页数（每张纸 2 个面/2 个书页），张纸 = 面数/4
    var sheets = null, outPages = pages, total4 = 0;
    if (foldId) {
      total4 = Math.ceil(pages / 4) * 4;
      sheets = total4 / 4;
      outPages = total4 / 2;
      sheet = 'A4';
    }
    if (foldId && pages && pages % 4) warn.push('页数不是 4 的倍数，拼版会补 ' + (total4 - pages) + ' 页空白（' + total4 + ' 个面）。');
    // 复原会把「折页」展开成原始页，页数会变（161 页样本实测 → 322 页）：
    // 这时再报「输出页数 / 张纸」就是错的，改成不确定 + 说明。
    if (on(1, 'unfold')) {
      warn.push('第 1 步「折页复原」会把折页展开成单页，页数会变（不到 2 倍，取决于原折法）；上面的页数 / 张数只是按当前源页估的，实际以生成结果为准。');
      outPages = null; sheets = null;
    }
    if ((on(3, 'a4tob5') || on(3, 'edgeplace')) && foldId){
      var tip = '拼版输出是 A3；用 A4 纸打时整体缩到 70.7%。';
      var gm = on(3, 'edgeplace') ? parseFloat(state.vals.gutter) : NaN;
      if (Number.isFinite(gm) && gm > 0){
        tip += '装订边 ' + gm + 'mm 在拼版后变成中缝两侧各一份 → 中缝共约 ' +
          (gm * 2).toFixed(0) + 'mm（A4 打 A3 缩后约 ' + (gm * 2 * 0.707).toFixed(1) + 'mm）。';
      } else if (on(3, 'edgeplace')) {
        tip += '装订边填的是 0，中缝不会有额外留白 —— 想留装订空间就填 5~15mm。';
      }
      warn.push(tip);
    }
    return { pages: pages, outPages: outPages, sheets: sheets, sheet: sheet, warn: warn };
  }

  // ---------- 参数渲染 ----------
  function paramRow(p) {
    var row = el('div', 'cp-row');
    if (p.label) {
      var lb = el('label', null, p.label);
      row.appendChild(lb);
    }
    var v = state.vals[p.k];
    if (p.type === 'seg') {
      var seg = el('div', 'cp-seg');
      p.options.forEach(function (o) {
        var b = el('button', null, o[1]);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(v) === String(o[0]) ? 'true' : 'false');
        b.onclick = function () { state.vals[p.k] = o[0]; render(); };
        seg.appendChild(b);
      });
      row.appendChild(seg);
    } else if (p.type === 'check') {
      var lab = el('label', 'cp-chk');
      lab.innerHTML = '<input type="checkbox"' + (v ? ' checked' : '') + '><span>' + p.text + '</span>';
      lab.querySelector('input').onchange = function (e) { state.vals[p.k] = e.target.checked; render(); };
      row.appendChild(lab);
    } else {
      var inp = document.createElement('input');
      inp.className = 'cp-inp';
      inp.type = 'text';
      inp.value = v;
      if (p.width) inp.style.width = p.width + 'px';
      if (p.ph) inp.placeholder = p.ph;
      inp.oninput = function (e) { state.vals[p.k] = e.target.value; };
      inp.onblur = function () { render(); };
      row.appendChild(inp);
    }
    var box = el('div', 'cp-prow');
    box.appendChild(row);
    if (p.hint) box.appendChild(el('p', 'cp-hint', p.hint));
    return box;
  }

  // 增删 PDF：两个开关，点击先后即执行顺序
  function editpdfBody() {
    var wrap = el('div');
    var row = el('div', 'cp-row');
    row.appendChild(el('label', null, '操作'));
    var box = el('div', 'cp-ops');
    [['add', '增加'], ['del', '删减']].forEach(function (pair) {
      var idx = state.ops.indexOf(pair[0]);
      var b = el('button', null, (idx >= 0 ? ['①', '②'][idx] + ' ' : '') + pair[1]);
      b.type = 'button';
      b.setAttribute('aria-pressed', idx >= 0 ? 'true' : 'false');
      b.onclick = function () {
        var i = state.ops.indexOf(pair[0]);
        if (i >= 0) state.ops.splice(i, 1); else state.ops.push(pair[0]);
        render();
      };
      box.appendChild(b);
    });
    row.appendChild(box);
    wrap.appendChild(row);
    wrap.appendChild(el('p', 'cp-hint', '点哪个哪个在前（①② 就是执行顺序），再点一次取消。'));

    state.ops.forEach(function (op, i) {
      var ob = el('div', 'cp-opbox');
      ob.appendChild(el('div', 'cp-ophd', '第 ' + (i + 1) + ' 个执行：' + (op === 'del' ? '删减' : '增加')));
      if (op === 'del') {
        ob.appendChild(paramRow({ k: 'del', label: '删减页码', type: 'text', ph: '如 3,7,9', hint: '逐个列，逗号分隔（不支持 9-12 这种区间）；页码按执行到这一步时算' }));
      } else {
        ob.appendChild(paramRow({ k: 'addAt', label: '插入位置', type: 'text', ph: '0 = 最前，填 N = 第 N 页之后' }));
        var row2 = el('div', 'cp-row');
        row2.appendChild(el('label', null, '增加内容'));
        var seg = el('div', 'cp-seg');
        [['blank', '空白页'], ['pdf', '自定义 PDF']].forEach(function (o) {
          var b = el('button', null, o[1]);
          b.type = 'button';
          b.setAttribute('aria-pressed', state.vals.addSrc === o[0] ? 'true' : 'false');
          b.onclick = function () { state.vals.addSrc = o[0]; render(); };
          seg.appendChild(b);
        });
        row2.appendChild(seg);
        ob.appendChild(row2);
        if (state.vals.addSrc === 'blank') {
          ob.appendChild(paramRow({ k: 'addCount', label: '空白页数', type: 'text', width: 70 }));
        } else {
          var f = el('div', 'cp-file', state.vals.addFile ? ('已选：' + state.vals.addFile.name) : '点击选择要插入的 PDF');
          f.onclick = function () { var inp = document.getElementById('chainAuxFile'); inp && inp.click(); };
          ob.appendChild(f);
          ob.appendChild(el('p', 'cp-hint', '插入的页面会等比缩放到原文件第 1 页的尺寸。'));
        }
      }
      wrap.appendChild(ob);
    });
    return wrap;
  }

  function paramsBlock(step) {
    var box = el('div', 'cp-params');
    var chosen = step.tools.filter(function (t) { return on(step.id, t.id); });
    if (!chosen.length) return null;
    chosen.forEach(function (t, idx) {
      var tb = el('div', 'cp-tbox');
      var hd = el('div', 'cp-tboxhd');
      hd.appendChild(el('span', 'cp-tname', t.name));
      if (chosen.length > 1) hd.appendChild(el('span', 'cp-tidx', '第 ' + (idx + 1) + ' 个工具'));
      tb.appendChild(hd);
      if (t.custom === 'editpdf') tb.appendChild(editpdfBody());
      else (t.params || []).forEach(function (p) { tb.appendChild(paramRow(p)); });
      box.appendChild(tb);
    });
    return box;
  }

  function chips(step) {
    var box = el('div', 'cp-chips');
    step.tools.forEach(function (t, i) {
      if (step.mutex && i > 0) box.appendChild(el('span', 'cp-or', '或'));
      var is = on(step.id, t.id);
      var locked = !is && totalSel() >= MAX_TOOLS;
      var b = el('button', 'cp-chip' + (is ? ' is-on' : '') + (locked ? ' is-locked' : ''), t.name);
      b.type = 'button';
      b.onclick = function () { toggle(step.id, t.id); };
      box.appendChild(b);
    });
    return box;
  }

  function summary() {
    var c = calc();
    var box = el('div', 'cp-sum');
    box.appendChild(el('h3', null, '生成摘要'));
    var rows = [
      ['源文件', SRC.name || '还没选文件'],
      ['源页数', SRC.pages ? SRC.pages + ' 页 / ' + SRC.mb + ' MB' : '—'],
      ['已选工具', totalSel() + ' / ' + MAX_TOOLS],
      ['输出页数', c.outPages ? (c.outPages + ' 页' + (c.sheets ? '（' + c.sheets + ' 张纸）' : '')) : '—'],
      ['输出纸张', c.sheet]
    ];
    rows.forEach(function (r) {
      box.appendChild(el('div', 'cp-kv', '<span>' + r[0] + '</span><b>' + r[1] + '</b>'));
    });
    c.warn.forEach(function (w) { box.appendChild(el('div', 'cp-warn', w)); });
    return box;
  }

  function counter() {
    var n = totalSel();
    return el('p', 'cp-count', '已选 <b>' + n + ' / ' + MAX_TOOLS + '</b> 个工具' + (n >= MAX_TOOLS ? ' · 已达上限' : ''));
  }

  // ---------- 两套布局 ----------
  function stepCard(step, i, withParams) {
    var card = el('section', 'cp-step' + (state.sel[step.id].length ? ' is-on' : ''));
    var hd = el('div', 'cp-step-hd');
    hd.appendChild(el('span', 'cp-idx', '第 ' + (i + 1) + ' 步'));
    var names = pickedNames(step.id);
    hd.appendChild(el('p', 'cp-picked' + (names.length ? '' : ' is-none'), names.length ? names.join(' + ') : '未选'));
    if (!names.length) hd.appendChild(el('p', 'cp-hint', step.hint));
    card.appendChild(hd);
    card.appendChild(chips(step));
    if (withParams) {
      var pb = paramsBlock(step);
      if (pb) card.appendChild(pb);
    }
    return card;
  }

  function renderA(root) {
    root.innerHTML = '';
    STEPS.forEach(function (s, i) { root.appendChild(stepCard(s, i, true)); });
    root.appendChild(counter());
    var sum = summary();
    sum.style.marginTop = '12px';
    root.appendChild(sum);
  }

  function renderC(root) {
    root.innerHTML = '';
    var bar = el('div', 'cp-cbar');
    STEPS.forEach(function (s, i) {
      var names = pickedNames(s.id);
      var b = el('button', 'cp-ccard' + (state.activeStep === s.id ? ' is-active' : ''));
      b.type = 'button';
      b.innerHTML = '<div class="cp-ci">第 ' + (i + 1) + ' 步</div>' +
        '<div class="cp-cn' + (names.length ? '' : ' is-none') + '">' + (names.length ? names.join(' + ') : '未选') + '</div>';
      b.onclick = function () { state.activeStep = s.id; render(); };
      bar.appendChild(b);
    });
    root.appendChild(bar);

    var cur = STEPS.filter(function (s) { return s.id === state.activeStep; })[0];
    var panel = el('div', 'cp-panel');
    panel.appendChild(chips(cur));
    var pb = paramsBlock(cur);
    if (pb) panel.appendChild(pb); else panel.appendChild(el('p', 'cp-hint', cur.hint));
    root.appendChild(panel);

    root.appendChild(counter());
    root.appendChild(summary());
  }

  function render() {
    var a = document.getElementById('chainA');
    var c = document.getElementById('chainC');
    if (a) renderA(a);
    if (c) renderC(c);
    var btn = document.getElementById('chainGo');
    if (btn) btn.disabled = totalSel() === 0 || !SRC.pages;
    var ec = document.getElementById('chainEc');
    if (ec) ec.checked = !!(document.getElementById('ecOverlayChk') || {}).checked;
  }

  // ---------- 执行 ----------
  function buildPlan() {
    var plan = [];
    // 第 1 步
    if (on(1, 'unfold')) plan.push({ step: 1, name: '折页复原', run: function (doc) {
      return unfoldGenerate({ srcDoc: doc, foldType: state.vals.foldType, chain: true });
    }});
    if (on(1, 'justify')) plan.push({ step: 1, name: '文字左对齐', run: function (doc) {
      return justifyGenerate({ srcDoc: doc, tight: parseInt(state.vals.tight, 10), chain: true });
    }});
    // 第 2 步：增删按点击顺序；页码在后
    if (on(2, 'editpdf')) {
      state.ops.forEach(function (op) {
        plan.push({ step: 2, name: op === 'del' ? '删减' : '增加', run: function (doc) {
          var o = {
            srcDoc: doc, chain: true, ops: [op],
            del: state.vals.del, addAt: state.vals.addAt,
            blank: state.vals.addSrc === 'blank',
            addCount: state.vals.addCount,
            addFileObj: state.vals.addSrc === 'pdf' ? state.vals.addFile : null
          };
          return editpdfGenerate(o);
        }});
      });
    }
    if (on(2, 'pagenum')) plan.push({ step: 2, name: '标记页码', run: function (doc) {
      var to = parseInt(state.vals.to, 10);
      return pagenumGenerate({ srcDoc: doc, from: parseInt(state.vals.from, 10),
        to: Number.isInteger(to) ? to : doc.getPageCount(), pos: state.vals.pos, chain: true });
    }});
    // 第 3 步
    if (on(3, 'a4tob5')) plan.push({ step: 3, name: 'A4 切小', run: function (doc) {
      return a4tob5Generate({ srcDoc: doc, inner: state.vals.inner, place: state.vals.place,
        k66: !!state.vals.k66, chain: true });
    }});
    if (on(3, 'edgeplace')) plan.push({ step: 3, name: '靠边放放', run: function (doc) {
      return edgeplaceGenerate({ srcDoc: doc, base: state.vals.base, gutter: state.vals.gutter, chain: true });
    }});
    // 第 4 步
    var foldId = null;
    ['fold', 'fold4', 'fold6', 'booklet'].forEach(function (x) { if (on(4, x)) foldId = x; });
    if (foldId) plan.push({ step: 4, name: toolById(foldId).name, run: function (doc) {
      return foldGenerate({ srcDoc: doc, mode: foldId, split: !!state.vals.split, chain: true });
    }});
    return plan;
  }

  // 步与步之间必须「落定」一次。
  // 原因（12-14 实测）：pdf-lib 的 embedPage 会把源页的 Resources 原样挂进新的 Form XObject，
  // 连续两遍不落定，第二遍的页面内容就全部丢失 —— 页数对、体积从 32 MB 掉到 99 KB、页面全空，
  // 而且不抛任何错（最坏的一种失败）。落定 = 序列化后再读回，等价于「存一份中间文件再上传」，
  // 但字节用完立刻丢弃，不留产物。代价：每步多一次编码 + 解析（16 MB 样本约 1 秒）。
  async function settle(doc) {
    var bytes = await doc.save({ objectsPerTick: 500 });
    return await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
  }

  async function run() {
    var srcFile = window.ToolsBridge ? window.ToolsBridge.getFile() : null;
    if (!srcFile) { toast('请先选一个 PDF 文件'); return; }
    var plan = buildPlan();
    if (!plan.length) { toast('至少选一个工具'); return; }
    var btn = document.getElementById('chainGo');
    if (btn) btn.disabled = true;
    msg('');
    var cur = null, trace = [], curStep = null;
    try {
      cur = await loadPdf(srcFile);
      var t0 = performance.now();
      for (var i = 0; i < plan.length; i++) {
        var step = plan[i];
        msg('第 ' + (i + 1) + '/' + plan.length + ' 步：' + step.name + ' 处理中…');
        // 让浏览器有机会刷新提示
        await new Promise(function (r) { setTimeout(r, 16); });
        curStep = step;
        var res = await step.run(cur);
        if (!res || !res.doc) {
          // 工具内部的校验失败是「写提示条 + return」，不会抛错；这里把真实原因捞出来，
          // 否则用户只会看到「没有拿到输出文档」，而原因写在单工具那个看不见的 #msg 里。
          var why = '';
          var m = document.getElementById('msg');
          if (m && m.textContent) why = m.textContent.replace(/^\s*⚠️?\s*/, '').split('\n')[0].trim();
          throw new Error(why || '没有拿到输出文档');
        }
        cur = res.doc;
        trace.push({ name: step.name, ms: Math.round(performance.now() - t0) });
        res = null;
        // 还有下一步时先落定，避免「两遍压页」把内容丢掉
        if (i < plan.length - 1) {
          msg('第 ' + (i + 1) + '/' + plan.length + ' 步：' + step.name + ' 完成，整理中…');
          await new Promise(function (r) { setTimeout(r, 16); });
          cur = await settle(cur);
        }
      }
      msg('打包中…');
      var name = ((srcFile && srcFile.name) || 'chain.pdf').replace(/\.pdf$/i, '') + '_加工链.pdf';
      var r = await saveDoc(cur, name);
      downloadPdf(r.bytes, r.name);
      var secs = ((performance.now() - t0) / 1000).toFixed(1);
      msg('✅ 完成 ' + plan.length + ' 步，' + (cur.getPageCount() + ' 页') + '，用时 ' + secs + ' 秒，开始下载。');
    } catch (e) {
      // 整条作废：不留半成品，明确说是哪一步、什么原因
      var reason = (e && e.message ? e.message : String(e));
      if (!curStep) {
        msg('✗ 读取 PDF 失败：' + reason + '\n整条流程已作废，没有生成任何文件。');
      } else {
        msg('✗ 第 ' + curStep.step + ' 步（' + curStep.name + '）失败：' + reason +
          '\n整条流程已作废，没有生成任何文件。');
      }
    } finally {
      cur = null;
      if (window.dropSrcCache) dropSrcCache();
      render();
    }
  }

  // ---------- 初始化 ----------
  function injectStyle() {
    if (document.getElementById('chainStyle')) return;
    var css = ''
      + '#chainRoot{--ci:#23221e;--ci2:#5f5d55;--ci3:#9a978c;--cg:#2f6f5e;--cgb:#e9f3ef;--cgl:#a6cec0;'
      + '--cl:#e6e3da;--cl2:#cfcabd;--cw:#a3541d;--cwb:#fdf2e7;--cwl:#efcba6}'
      + '.cp-bar{display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap}'
      + '.cp-file{flex:1;min-width:200px;border:1px dashed var(--cl2);border-radius:10px;padding:11px 13px;'
      + 'font-size:13px;color:var(--ci3);cursor:pointer;text-align:center;background:#fff}'
      + '.cp-file:hover{border-color:var(--cgl);color:var(--cg)}'
      + '.cp-msg{font-size:12.5px;color:var(--ci2);margin:0 0 10px;white-space:pre-line;min-height:18px}'
      + '.cp-step,.cp-panel,.cp-sum{background:#fff;border:1px solid var(--cl);border-radius:12px;padding:14px 15px;margin-bottom:10px}'
      + '.cp-step-hd{display:block;margin-bottom:10px}'
      + '.cp-idx{display:block;font-size:11px;color:var(--ci3);margin-bottom:2px;letter-spacing:.03em}'
      + '.cp-picked{font-size:15px;font-weight:600;margin:0;color:var(--ci);line-height:1.35}'
      + '.cp-picked.is-none{color:var(--ci3);font-weight:400;font-size:14px}'
      + '.cp-hint{font-size:11.5px;color:var(--ci3);margin:3px 0 0;line-height:1.5}'
      + '.cp-chips{display:flex;flex-wrap:wrap;gap:7px;align-items:center}'
      + '.cp-chip{border:1px solid var(--cl2);background:#fff;border-radius:9px;padding:7px 12px;cursor:pointer;'
      + 'font:inherit;font-size:12.5px;color:var(--ci2)}'
      + '.cp-chip:hover{border-color:var(--ci3)}'
      + '.cp-chip.is-on{background:var(--cgb);border-color:var(--cgl);color:var(--cg);font-weight:600}'
      + '.cp-chip.is-locked{opacity:.42;cursor:not-allowed}'
      + '.cp-or{font-size:11px;color:var(--ci3)}'
      + '.cp-params{margin-top:12px;padding-top:12px;border-top:1px dashed var(--cl)}'
      + '.cp-tbox{border:1px solid var(--cl2);border-radius:10px;padding:11px 13px;margin-bottom:9px;background:#fdfcf9}'
      + '.cp-tbox:last-child{margin-bottom:0}'
      + '.cp-tboxhd{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid var(--cl)}'
      + '.cp-tname{font-size:12.5px;font-weight:600;color:var(--ci2)}'
      + '.cp-tidx{font-size:11px;color:var(--ci3)}'
      + '.cp-prow{margin-bottom:8px}.cp-prow:last-child{margin-bottom:0}'
      + '.cp-row{display:flex;align-items:center;gap:9px;flex-wrap:wrap}'
      + '.cp-row>label{font-size:12.5px;color:var(--ci2);min-width:70px}'
      + '.cp-inp{font:inherit;font-size:13px;padding:6px 9px;border:1px solid var(--cl2);border-radius:8px;background:#fff;color:var(--ci);min-width:90px}'
      + '.cp-seg{display:inline-flex;border:1px solid var(--cl2);border-radius:8px;overflow:hidden;flex-wrap:wrap}'
      + '.cp-seg button{border:0;border-right:1px solid var(--cl2);background:#fff;color:var(--ci2);font:inherit;font-size:12.5px;padding:6px 11px;cursor:pointer}'
      + '.cp-seg button:last-child{border-right:0}'
      + '.cp-seg button[aria-pressed="true"]{background:var(--cgb);color:var(--cg);font-weight:600}'
      + '.cp-ops{display:inline-flex;gap:8px;flex-wrap:wrap}'
      + '.cp-ops button{border:1px solid var(--cl2);background:#fff;border-radius:9px;padding:6px 12px;font:inherit;font-size:12.5px;color:var(--ci2);cursor:pointer}'
      + '.cp-ops button[aria-pressed="true"]{background:var(--cgb);border-color:var(--cgl);color:var(--cg);font-weight:600}'
      + '.cp-opbox{border:1px dashed var(--cl2);border-radius:9px;padding:9px 11px;margin-top:8px;background:#fff}'
      + '.cp-ophd{font-size:11.5px;color:var(--ci3);margin-bottom:7px}'
      + '.cp-chk{display:flex;align-items:flex-start;gap:8px;font-size:12.5px;color:var(--ci2);cursor:pointer;line-height:1.5}'
      + '.cp-chk input{width:16px;height:16px;margin-top:1px;accent-color:var(--cg);flex:none}'
      + '.cp-file2{border:1px dashed var(--cl2);border-radius:9px;padding:9px 12px;font-size:12.5px;color:var(--ci3);cursor:pointer;text-align:center}'
      + '.cp-file2:hover{border-color:var(--cgl);color:var(--cg)}'
      + '.cp-count{font-size:12px;color:var(--ci3);margin:12px 0}'
      + '.cp-count b{color:var(--cg)}'
      + '.cp-sum h3{font-size:12.5px;font-weight:600;margin:0 0 9px;color:var(--ci2)}'
      + '.cp-kv{display:flex;justify-content:space-between;gap:10px;font-size:13px;padding:5px 0;border-bottom:1px dashed var(--cl)}'
      + '.cp-kv:last-of-type{border-bottom:0}'
      + '.cp-kv b{font-weight:600;text-align:right;color:var(--ci)}'
      + '.cp-warn{background:var(--cwb);border:1px solid var(--cwl);color:var(--cw);border-radius:9px;padding:8px 10px;font-size:12px;margin-top:7px;line-height:1.5}'
      + '.cp-cbar{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}'
      + '.cp-ccard{border:1px solid var(--cl);background:#fff;border-radius:11px;padding:11px 12px;cursor:pointer;text-align:left;font:inherit}'
      + '.cp-ccard.is-active{border-color:var(--cgl);background:var(--cgb)}'
      + '.cp-ci{font-size:10.5px;color:var(--ci3)}'
      + '.cp-cn{font-size:13.5px;font-weight:600;color:var(--ci2);margin-top:3px;line-height:1.4}'
      + '.cp-cn.is-none{color:var(--ci3);font-weight:400}'
      + '.cp-ccard.is-active .cp-cn{color:var(--cg)}'
      + '.cp-actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px}'
      + '.cp-ec{display:flex;align-items:center;gap:7px;font-size:13px;color:var(--ci2)}'
      + '.cp-ec input{width:16px;height:16px;accent-color:var(--cg)}'
      + '.cp-go{border:0;border-radius:10px;background:var(--cg);color:#fff;font:inherit;font-size:14px;font-weight:600;padding:12px 26px;cursor:pointer}'
      + '.cp-go:disabled{background:#dcd9d0;color:#8f8c82;cursor:not-allowed}'
      + '#chainA{display:none}#chainC{display:none}'
      + '@media(max-width:899px){#chainA{display:block}#chainC{display:none}}'
      + '@media(min-width:900px){#chainA{display:none}#chainC{display:block}}';
    var st = document.createElement('style');
    st.id = 'chainStyle';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function init() {
    if (inited) return;
    var root = document.getElementById('chainRoot');
    if (!root) return;
    inited = true;
    injectStyle();
    root.innerHTML = '';

    // 文件区：复用单工具的 pick()，保证 fileObj 只有一份
    var bar = el('div', 'cp-bar');
    var fileBox = el('div', 'cp-file', '点击选择 PDF（或先在「单工具」里选好，切过来会带上）');
    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'application/pdf,.pdf';
    fileInput.id = 'chainFile';
    fileInput.style.display = 'none';
    fileInput.onchange = function () {
      if (fileInput.files && fileInput.files[0]) {
        SRC.pages = 0;                       // 换文件了，页数要重新读
        window.pick(fileInput.files[0]);
      }
      syncSrc();
      render();
      ensurePages();                          // 异步补页数，读完自动可点「生成」
    };
    fileBox.onclick = function () { fileInput.click(); };
    bar.appendChild(fileBox);
    bar.appendChild(fileInput);

    // 第二份文件（自定义 PDF 用）
    var aux = document.createElement('input');
    aux.type = 'file';
    aux.accept = 'application/pdf,.pdf';
    aux.id = 'chainAuxFile';
    aux.style.display = 'none';
    aux.onchange = function () {
      state.vals.addFile = (aux.files && aux.files[0]) || null;
      render();
    };
    bar.appendChild(aux);
    root.appendChild(bar);

    root.appendChild(el('p', 'cp-msg', ''));
    var msgEl2 = root.querySelector('.cp-msg');
    msgEl2.id = 'chainMsg';

    var a = el('div'); a.id = 'chainA';
    var c = el('div'); c.id = 'chainC';
    root.appendChild(a);
    root.appendChild(c);

    var actions = el('div', 'cp-actions');
    var ec = el('label', 'cp-ec');
    ec.innerHTML = '<input type="checkbox" id="chainEc"><span>叠加护眼</span>';
    actions.appendChild(ec);
    var go = el('button', 'cp-go', '生成最终 PDF');
    go.id = 'chainGo';
    go.type = 'button';
    go.onclick = run;
    actions.appendChild(go);
    root.appendChild(actions);

    ec.querySelector('input').onchange = function (e) {
      var real = document.getElementById('ecOverlayChk');
      if (real) {
        real.checked = e.target.checked;
        real.dispatchEvent(new Event('change'));
      }
    };

    syncSrc();
    render();
  }

  function syncSrc() {
    var f = window.ToolsBridge ? window.ToolsBridge.getFile() : null;
    SRC.name = f ? f.name : '';
    SRC.mb = f ? (f.size / 1048576).toFixed(2) : 0;
    SRC.pages = (window.ToolsBridge ? window.ToolsBridge.getPages() : 0) || SRC.pages;
    var box = document.querySelector('#chainRoot .cp-file');
    if (box) box.textContent = f ? ('已选择：' + f.name + '（' + SRC.mb + ' MB）') : '点击选择 PDF（或先在「单工具」里选好，切过来会带上）';
  }

  // 页数：单工具选文件后会解析；这里兜一下，进链条时若还没有就自己读一次
  async function ensurePages() {
    var f = window.ToolsBridge ? window.ToolsBridge.getFile() : null;
    if (!f || SRC.pages) return;
    msg('读取页数…');
    try {
      var doc = await window.ToolsBridge.load(f);
      SRC.pages = doc.getPageCount();
    } catch (e) { SRC.pages = 0; msg('读不出这份 PDF 的页数：' + (e && e.message ? e.message : e)); }
    syncSrc();
    render();
    if (SRC.pages) msg('');
  }

  window.chainEnter = function () {
    init();
    syncSrc();
    render();
    ensurePages();
  };
  window.chainRun = run;
  window.chainState = state;

  // FIX(2026-12-14): 页面按 localStorage 恢复「组合工具」时，main.js 的 setMode() 在
  // chain.js 加载之前就执行了 —— 那时 window.chainEnter 还不存在，于是只把容器显示出来、
  // 内容从没初始化，界面一片空白（手机上尤其容易撞上：关掉页面再打开就恢复成 chain）。
  // 这里补一次自检：本文件已加载完，若当前模式就是 chain，立刻初始化。
  if (window.appMode === 'chain') {
    try { window.chainEnter(); } catch (e) { console.error('chain init failed', e); }
  }
})();
