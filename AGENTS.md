# AGENTS.md — 给接手这个项目的 AI

**每次新会话先读这份 + `README.md`，不要重新摸索，不要问已经在文件里写清楚的事。**

## 这是个什么项目

`index.html` + `main.js` + `core.js` + `pdflib.js` 组成的**纯前端 PDF 拼版工具**，13 个工具，
部署在 GitHub Pages（`duoduoK/pdf-tools`）。没有构建步骤、没有框架、没有 npm 依赖。
所有 PDF 处理在浏览器里用 pdf-lib 完成，禁止引入任何上传/后端方案。

## 三条硬规矩（违反过一次，别再犯）

1. **加库先算账。** `index.html` 体积红线 ~641 KB / 启动 ~72 ms。要内联新库前，先用
   `~/.workbuddy/skills/single-file-html-perf` 的方法实测「它值多少 ms」，报给用户再决定。
   1.41 MB 的 pdf.js 已经被删过两次，**不要第三次加回来**。
2. **新模式分发放进 try。** `btnEl.onclick` 中整段模式分发在 try/catch 里（main.js L1688 附近）。
   漏在外面 → 异常变未捕获 rejection → 页面永远「处理中…」→ 用户以为卡死。
3. **改完必须两端验收。** 电脑（Chrome）+ 手机（390×844 模拟或真机）。三处最易只在一边坏：
   下载行为、CSS 断点、手机内存（>200 MB 文件）。

## 改代码的路径

| 要改什么 | 动哪里 |
|---|---|
| 界面、卡片、文案、CSS | 只动 `index.html` |
| 工具逻辑、生成算法 | `main.js`（生成函数命名 `xxxGenerate()`） |
| 文字左对齐算法 | `core.js` **和** `justify_core.js`（内容必须一致） |
| 离线单文件版 | **已冻结（2026-12-13 起不再更新）**，别改也别重建 |

加工具照 `README.md` 的「7 步」走，别自创顺序。

## 已知的坑（都在 `docs/技术档案.md` 有展开，这里只列触发条件）

- 用 `MediaBox` 算尺寸 → 扫描版/跨页版出错。**一律 `CropBox`**，用 `visibleBoxOf()` / `normalizedVisibleBox()`。
- 直接追加内容流做叠印 → 源流里的 `cm` 跨流延续，只盖住一部分页。**先 `page.node.normalizedEntries()`**。
- 嵌入子区域（半页、跨页拆分）→ 忘了减去 bbox 原点，画出另一半。矩阵用 `[1,0,0,1,-bbox.left,-bbox.bottom]`。
- `/Rotate=180` 的页 → 上下颠倒。旋转要**烘焙进 embedPage 的 transformationMatrix**，不要用 `drawPage({rotate})`（支点在 (0,0)，内容会被推出页面）。
- 诊断 embedPage 崩溃时先调了 `page.Contents()` → 绕过 flate 解码，bug 不复现。**别先碰它。**
- 从内联 HTML 里 `new Function` 提函数 → 忘了立即调用 `(...)()`，传进 PDF 的是函数 → 矩阵 NaN → 内容画飞。
- 自动两端对齐的 PDF 是「逐字符 `Tm` + 空格独立块」型；Span 型本来就不是两端对齐，判「无需修」是对的。

## 验证怎么做（别凭感觉）

- **语法**：`node --check main.js core.js justify_core.js`
  ⚠️ 语法过不代表没错：把 `loadPdf(fileObj)` 改成 `opts.srcDoc || ...` 却忘了加形参，
  `node --check` 一声不响，只有真跑起来才炸（12-13 踩过）。**改完必须真跑一次**。
- **改代码定位要唯一**：同一个替换串可能在多个函数里出现（`const src = await loadPdf(fileObj);` 就有 5 处），
  批量替换前先 `grep -c` 数一下，或用带上下文的唯一片段。
- **功能**：起 8770 端口，用真实 PDF 跑一遍；产物用 PyMuPDF（fitz）核页数、逐页文本差异、渲染抽页目视。
- **左对齐专用**：`scripts/test_justify_browser.js` 自动跑「选模式→上传→生成→收下载→核页数」，
  改了 `core.js` / `justify_core.js` 必跑。跑法见 `README.md`「左对齐回归测试」。
  puppeteer-core 装在隔离工作区（`/Users/kanata/.workbuddy/binaries/node/workspace`），项目里**不要**建 node_modules。
- **回归比对**：`python3 scripts/cmp_pdf.py 旧.pdf 新.pdf` —— 比页数 / 每页尺寸 / 逐页文本，
  改造前后各跑一次就能确认「行为没变」。拼版类文本顺序会变，加 `--geometry-only` 只比几何。
- **自动跑单个工具**：`node scripts/smoke_tools.js --tool <mode> --pdf <路径> --out /tmp/x --set k=v`
  （走真实浏览器：选模式→上传→设参数→生成→收下载）。依赖 8770 服务 + 隔离工作区的 puppeteer-core。
- **几何**：核验 dpi **≥150**（45 dpi 会把淡边缘判成偏移，出现过 -6.28pt 的假阳性）。
- **文件大小**：输出远小于输入先别慌，可能是图像去重（`garbage=4` 收掉重复图像流），要核引用数一致。

## 跟用户怎么打交道

- 结论带数据（像素、毫秒、KB、页数），不说「应该没问题」。
- 改动用**对比表**（改前 → 改后）汇报，让他一眼核对手改有没有被吃掉。
- 他会在意「手机端能不能用」「会不会变慢」「体积有没有涨」——主动给这三个数。
- 定稿前不做版本号、不写变更记录；定稿后才算正式变更。
- 对外动作（push、发布、发给别人）先问一句。

## 当前未完成

- **已推送，分叉历史收敛**（2026-12-14）：`merge origin/main` 后 push 成功，远端 `main` 与本地一致。
  以后直接 `git push` 即可，不需要再 merge。
- **推送需要一个有写权限的账号**：本机 keychain 里存的是 `huiping-chen_tongdun`，
  对 `duoduoK/pdf-tools` 无写权限，直接 `git push` 会 403。
  临时办法：`git push "https://x-access-token:<duoduoK 的 PAT>@github.com/duoduoK/pdf-tools.git" main`
  —— 只放在命令行里，**不要写进 `git remote set-url`**，用完就该吊销那个 token。
  另：SSH 22 与 443 在这台机器上都被网络拦（连接被 reset），别浪费时间试 SSH。
- **离线单文件版不更新**（2026-12-13 定）。不用跑 `tools/build_single.py`，也不用 `--check` ——
  那个文件已冻结，`--check` 只会一直报「不同步」，属预期。发布只发拆分版。
- 判断「线上到底有没有」时，**先 `git fetch` 再看 `origin/main`**；只读本地引用会拿到过期快照（这个坑踩过）。
