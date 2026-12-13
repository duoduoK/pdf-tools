# PDF 工具集（pdf-tools）

纯前端 PDF 拼版 / 印刷预处理工具。**PDF 全程在浏览器本地处理，不上传、不联网、不扣额度。**
单个 `index.html` + 三个 js，无构建步骤、无框架、无依赖安装。

- 线上：https://duoduok.github.io/pdf-tools/
- 仓库：`duoduoK/pdf-tools`，分支 `main`（本目录已带 git 历史）
- 工具数：13

---

## 30 秒跑起来

```bash
cd /Users/kanata/WorkBuddy/pdf工具集
python3 -m http.server 8770
# 打开 http://localhost:8770/
```

端口**固定用 8770**（8765 上曾有僵死进程）。也可以直接 `./tools/serve.sh`。

---

## 文件结构

| 文件 | 作用 | 能不能手改 |
|---|---|---|
| `index.html` | 页面结构 + 全部 CSS（39 KB） | ✅ 改 UI 只动这里 |
| `main.js` | 13 个工具的全部逻辑 + 交互（95 KB） | ✅ 主战场 |
| `core.js` | 文字左对齐核心算法（5.4 KB） | ✅ 页面加载的是它 |
| `justify_core.js` | 与 `core.js` **内容完全相同**，供技能/外部复用 | ✅ 改算法时两处同步 |
| `pdflib.js` | pdf-lib 压缩版（524 KB） | ❌ 第三方库，别手改 |
| `离线单文件版_PDF工具集.html` | 三个 js 内联后的成品，**已冻结：2026-12-13 起不再更新** | ❌ 别动 |
| `scripts/*.py` | 算法原型（Python），调试/验证用，不进网页 | ✅ |
| `scripts/test_justify_browser.js` | 左对齐的浏览器回归测试（puppeteer 驱动本机 Chrome） | ✅ |
| `tools/build_single.py` | 内联生成脚本，保留备查；**已移出发布流程** | ✅ |
| `tools/serve.sh` | 本地起 8770 静态服务 | ✅ |
| `docs/` | 技术档案 / 开发日志 / 发布流程 | ✅ 持续追加 |

---

## 改代码前必须知道的三条

1. **加第三方库先算账。** 体积红线：`index.html` 目标 ~641 KB、启动 ~72 ms。
   实测 1.41 MB 的 pdf.js 无论怎么内联都要 +220~330 ms 启动——唯一解是别加。
2. **新增模式的逻辑分发放进 try。** `btnEl.onclick` 里整段分发被包在 try 中（见 main.js L1688），
   漏在外面会让异常变成未捕获的 promise 拒绝，页面永远停在「处理中…」，看起来像卡死。
3. **本地电脑端 + 手机端都验过再发。** 下载行为、CSS 断点、内存占用三处最容易只在一边坏。

---

## 13 个工具

| 分组 | 工具 | mode | 生成函数 |
|---|---|---|---|
| 拼版折书 | 一张一折 | `fold` | 共用 `btnEl.onclick` 主链路 |
| | 四张一折 | `fold4` | 同上 |
| | 六张一折 | `fold6` | 同上 |
| | 整体对折 | `booklet` | 同上 |
| | 折页复原 | `unfold` | `unfoldGenerate()` |
| 书皮 | 书皮 | `cover` | `coverGenerate()` |
| 页面 | 提取 | `extract` | `extractGenerate()` |
| | A4 切小 | `a4tob5` | `a4tob5Generate()` |
| | 靠边放放 | `edgeplace` | `edgeplaceGenerate()` |
| | 增删PDF | `editpdf` | `editpdfGenerate()` |
| | 标记页码 | `pagenum` | `pagenumGenerate()` |
| | 文字左对齐 | `justify` | `justifyGenerate()` |
| | 假装护眼 | `eyecare` | `eyecareGenerate()` |

---

## 加一个新工具：7 步

以当年加「文字左对齐」为例，照抄这个顺序不会漏：

1. **`index.html` 加卡片**：在对应分组里加 `<div class="mode" data-mode="xxx">` + 图标 + `.t` 标题。
2. **`main.js` 的 `TOOL_META`**（L46）加一项：`{ group, intro }`，`intro` 是类别框下方显示的说明。
3. **`index.html` 加选项块**：`<div id="xxxBlock">`（默认 `display:none`）+ 该工具的说明 `<div id="xxxHow">`。
4. **`showMode()`**（L303）加分支：进该模式时显示 `xxxBlock`、隐藏其他块。
5. **写 `xxxGenerate()`**：拿到 `fileObj` → `loadPdf()` → `PDFDocument.create()` → 逐页 `safeEmbedPage`/`placeCopiedPage` → `finalizeDoc(out, name)`。
6. **`btnEl.onclick`**（L1688 的 try 内）加一行分发：`if (current === 'xxx'){ await xxxGenerate(); afterGen(); return; }`。
7. **需要「叠加护眼」就登记**：把 mode 加进 `EC_STACKABLE`（L1436）；不需要就别加。

`finalizeDoc()` 负责叠护眼色 + 触发下载 + 命名；`afterGen()` 负责复位状态和清缓存（>80 MB 会 `dropSrcCache()`）。

---

## 关键内部约定

- **页 = 打印纸**。「一页一折」= 1 张纸折一次（4 个 PDF 页/张）。
- 所有取尺寸的地方都用 **CropBox**（`visibleBoxOf()` / `normalizedVisibleBox()`），不用 MediaBox —— 扫描版和倒置框全靠这个兜住。
- 倒置框（负宽高）先摆正再算缩放，否则内容飞出页面。
- 源 PDF 解析结果按 File 缓存（`_srcCache`）：`loadPdf(file)` 复用，`loadPdf(file, true)` 强制重解析（就地改写源的「假装护眼」必须用 true）。
- 下载兜底 `window.open` 只给手机微信/QQ；桌面只走一次 `a.click()`，否则会下两份。

---

## 左对齐回归测试（改了 `core.js` 就跑）

左对齐改一次就可能悄悄失效——词距看着「差不多」、缩进丢了一行、大文件静默超时，肉眼翻 PDF 都看不出来。
`scripts/test_justify_browser.js` 走真实浏览器链路：选模式 → 上传 → 生成 → 收下载 → 核产物。

```bash
# 1) 先起服务（8770）
bash tools/serve.sh &
# 2) 跑测试（puppeteer-core 装在隔离工作区，不需要项目装 node_modules）
NODE_PATH=/Users/kanata/.workbuddy/binaries/node/workspace/node_modules \
  node scripts/test_justify_browser.js --pdf ~/样本.pdf --verify
```

它会核：面板是否显示、按钮禁用/启用时机、完成提示是否可判定、产物是否真的落盘、页数是否一致、控制台有无 JS 报错。
退出码 0 = 通过。`--verify` 需要 PyMuPDF（managed venv 里已装）。

---

## 发布

```bash
# 1) 本地验收（电脑 + 手机）
# 2) 提交 + 推送（Pages 约 1 分钟生效）
git add -A && git commit -m "..." && git push
```

**不再生成离线单文件版**（2026-12-13 决定）。`tools/build_single.py` 保留但不进发布流程，
也不用再跑 `--check` —— 那个文件已经冻结，跑 `--check` 只会一直报「不同步」。

细节与踩坑（含 token / credential.helper 抢凭证问题）见 `docs/发布流程.md`。

---

## 现在的状态（2026-12-13，已实测核对线上）

- **线上（GitHub Pages）已经是含 12-05 倒置框修复的版本**：远端 `main` = `8b08806`，
  实测 `https://duoduok.github.io/pdf-tools/main.js` → 200、95082 B、含 `normalizedVisibleBox` 3 处。
- **本地与远端历史分叉**：内容基本一致（5 个源文件里只有 `main.js` 差一段注释），
  但本地多了 `README/AGENTS/docs/scripts/tools`，远端多了 6 个提交（含倒置框修复）。
  → 同步要 **merge**，不是 fast-forward。
- **离线单文件版已冻结**（2026-12-13 决定不再更新）。线上那份停在 `a0e2d8f`，不含倒置框修复 ——
  知道就行，**不用管**，也不再重建。唯一入口以 Pages 上的拆分版为准。
