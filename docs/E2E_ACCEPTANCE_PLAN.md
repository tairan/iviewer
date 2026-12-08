# iViewer (macOS) v1.0 端到端（E2E）验收规划

> **关联文档**：[docs/PRD.md](./PRD.md) ｜ [docs/ARCHITECTURE.md](./ARCHITECTURE.md)  
> **验收目标**：确保 iViewer v1.0 全量功能、渲染保真度、沙盒合规性、性能指标与 Mac App Store 上架要求 100% 达标后方可发布。

---

## 1. 四层验收金字塔与放行策略

| 层级 | 测试形态 | 执行环境 / 工具 | 自动化程度 | 触发时机 | 放行门槛 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **L1 合规门禁** | License 白名单、离线静态扫描、Entitlements 校验 | Node / Shell 脚本 (`scripts/`) | 100% 自动 | 每次 PR / Push | **0 违规** |
| **L2 Web 引擎 E2E** | 渲染、6 大图表、公式、主题、Lightbox、批注、Slidev、XSS、DOCX 结构验真 | **Playwright (WebKit 引擎)** + Vitest + JSZip | 100% 自动 | 每次 PR / Push | **100% 通过** |
| **L3 原生应用 E2E** | 真实沙盒态 `iViewer.app` 全链路 UI、多标签、Live Reload、沙盒授权、导出、设置 | **XCUITest** + XCTest | 100% 自动 | PR 合并 / 每日构建 | **100% 通过** |
| **L4 发布专项验收** | Quick Look 实测、Word/Pages/LibreOffice 三端验稿、断网飞行模式、性能基线、MAS 预检 | Instruments + `qlmanage` + 真机多端人工核验 | 半自动 + 清单签收 | Release Candidate | **全部 P0 项 Sign-off** |

> **关键设计**：L2 强制使用 **Playwright `webkit`** 引擎而非 Chromium，确保与 macOS `WKWebView` 的排版、SVG 渲染、Canvas 光栅化、CSS `@media print` 和选中文本 Range 行为高度一致。

---

## 2. 标准测试样本集（`fixtures/`）

所有自动化测试与人工验收共用同一套版本化样本库，保证回归口径一致：

| 样本编号 | 文件/目录 | 覆盖场景 |
| :--- | :--- | :--- |
| `F01` | `01-gfm-basics.md` | H1~H6 层级、YAML Frontmatter、复杂表格、任务列表、脚注、Alerts/Callouts、Emoji、10+ 语言代码块 |
| `F02` | `02-diagrams-all.md` | 同文档包含 **Mermaid（流/时序/甘特）、Vega / Vega-Lite、Graphviz DOT、draw.io XML、JSON Canvas、Infographic、PlantUML、ECharts、SVG** 全部图表引擎 |
| `F03` | `03-math-latex.md` | 行内公式、块级方程组、矩阵、积分求和、希腊字母 + 1 个故意语法错误的公式（验证降级不崩页） |
| `F04` | `04-local-assets/` | `index.md` 引用 `./images/arch.png`、`./images/logo.svg` 及相对链接 `./sub/detail.md`、`#anchor`、外部 `https://` 链接 |
| `F05` | `05-slidev-deck.md` | 含 Slidev frontmatter 与 5 页 `---` 幻灯片（含代码高亮与 Mermaid 图表） |
| `F06` | `06-xss-security.md` | `<script>alert(1)</script>`、`<img onerror=...>`、`javascript:` 链接、SVG 内嵌脚本、路径穿越 `../../../etc/passwd` |
| `F07` | `07-large-5mb.md` | 5MB 超长技术文档（含 500+ 标题、30+ Mermaid 图表、200+ 代码块），用于懒渲染与内存压测 |
| `F08` | `08-edge-cases/` | 空文件 `empty.md`、UTF-16/GBK 编码文件、损坏 Mermaid/draw.io 语法、超宽表格、超长无空格行 |
| `F09` | `09-docx-showcase.md` | 综合导出验收金样：中英混排 + 表格 + 高亮代码 + LaTeX 公式（分数/矩阵/积分）+ Mermaid + Vega + 本地图片 |

---

## 3. 分层 E2E 验收用例矩阵

### 3.1 L1：合规与安全静态门禁（CI 阻断级）

| 用例 ID | 检查项 | 验证方式 | 通过标准 |
| :--- | :--- | :--- | :--- |
| `L1-01` | 开源许可证白名单审计 | 运行 `node scripts/audit-licenses.mjs` 扫描全量直接与传递依赖 | 0 个 GPL / LGPL / AGPL / 未知协议依赖 |
| `L1-02` | 离线零外网静态扫描 | 扫描打包后的 `WebApp` 与 `QuickLook` 产物，正则检查外部 CDN URL（`https://cdn` / `fonts.googleapis` 等） | 0 处运行时外部资源加载 |
| `L1-03` | Entitlements 权限最小化校验 | `codesign -d --entitlements -` 检查 `iViewer.app` 与 `.appex` | 主应用开启 `app-sandbox` + WKWebView 必需的 `network.client`（无 `network.server`）；Quick Look 扩展仅 `app-sandbox`（无任何网络权限）；主应用注入 `WKContentRuleList` + `connect-src 'none'` 阻断外网 |
| `L1-04` | Universal Binary 架构校验 | `lipo -info` 检查主程序与扩展二进制 | 同时包含 `arm64` 与 `x86_64` |

---

### 3.2 L2：Web 引擎端到端自动化（Playwright WebKit）

| 用例 ID | 对应 PRD 模块 | 核心测试步骤与断言 |
| :--- | :--- | :--- |
| `L2-01` | 模块 2.1 / 2.2 | 加载 `F01`：断言 Frontmatter 渲染为可折叠卡片；GFM 表格/任务列表/Alerts 渲染正确；代码块 Shiki 高亮生效且点击「复制」发出 `copyText` 消息 |
| `L2-02` | 模块 2.3 | 加载 `F03`：断言合法公式生成 `.katex` DOM；非法公式局部降级展示错误提示且同页其余公式正常渲染 |
| `L2-03` | 模块 2.4 | 加载 `F02`：滚动触发懒渲染，断言 Mermaid / Vega / Vega-Lite / Graphviz / draw.io / Canvas / Infographic / PlantUML / ECharts / SVG 均输出非空本地 `<svg>` 且 `boundingBox.width > 0 && height > 0`，无控制台未捕获异常 |
| `L2-04` | 模块 2.5 | 点击 `F02` 中 Mermaid 图表：断言 Lightbox 弹出；滚轮缩放改变 transform scale；点击 1:1 重置；点击「另存为 SVG/PNG」触发合法 base64 回调；按 `ESC` 关闭 |
| `L2-05` | 模块 2.6 | 切换 `Raw` 视图：断言显示原始 Markdown 行号与高亮文本；切回 `Rendered` 恢复正常 |
| `L2-06` | 模块 3.1 / 3.2 | 加载 `F01`：验证 `tocUpdated` 返回完整层级树；滚动正文触发 `activeHeadingChanged`；触发搜索 `query` 断言高亮数量准确、支持大小写切换及上下跳转 |
| `L2-07` | 模块 3.3 | 模拟 `updateDocument`（修改文末内容）：断言文档更新后视口滚动锚点偏移误差 `< 24px`，且未改动图表命中 SVG 缓存未发生重建闪烁 |
| `L2-08` | 模块 4.1 / 4.2 | 遍历切换 20+ 亮/暗主题、4 档版心宽度与 50%~200% 缩放：断言 CSS Variables 正确生效、正文对比度可读、无横向溢出破坏布局 |
| `L2-09` | 模块 5.1 | 对 `F09` 执行 `exportRequest(docx)`：**使用 JSZip 解压返回的 `.docx` 二进制**，断言：`word/document.xml` 为合法 XML、包含 `<m:oMath>` 原生公式节点、包含 `<w:tbl>` 表格、`word/media/` 下存在全部图表与本地图片 PNG 且尺寸 > 0 |
| `L2-10` | 模块 5.3 | 对 `F09` 执行 `exportRequest(html)`：断言导出单文件 HTML 内联 CSS 与图片/SVG，独立在无网浏览器页面打开无任何网络请求且视觉完整 |
| `L2-11` | 模块 6.1 | 开启 Remark 模式：划选文本创建 2 条批注 → 模拟正文前部插入 3 行并热刷新 → 断言批注模糊重锚定成功；导出 Markdown 审阅意见断言包含引用原文与批注内容 |
| `L2-12` | 模块 6.2 | 加载 `F05`：断言 `hasSlidev === true`；切入 Slidev 模式按右方向键翻页至第 5 页、左键回退、`ESC` 退出 |
| `L2-13` | 安全与边界 | 加载 `F06` 与 `F08`：断言 0 次 JS 执行（`window.__xss` 未定义）、路径穿越被拦截；空文件、损坏 Mermaid / Vega / PlantUML / ECharts / SVG / Infographic 语法显示友好降级提示，页面不白屏 |

---

### 3.3 L3：macOS 原生应用端到端自动化（XCUITest）

| 用例 ID | 对应 PRD 模块 | 核心测试步骤与断言 |
| :--- | :--- | :--- |
| `L3-01` | 模块 1.1 | 冷启动应用进入欢迎页；通过打开文件加载 `F01`，断言窗口标题、Proxy Icon 及内容区正常呈现；「最近打开」列表更新 |
| `L3-02` | 模块 1.2 | **沙盒权限闭环**：在未授权父目录状态下打开 `F04/index.md` → 断言顶部弹出沙盒授权提示 Banner；点击授权后授予 `F04/` 目录 → 断言 Banner 消失、本地图片加载成功、偏好设置「已授权文件夹」列表新增该目录，重启 App 后 Bookmark 仍有效且不再弹窗 |
| `L3-03` | 模块 1.3 / 1.4 | 打开文件夹 `F04/` → 断言左侧文件树仅列出目录与 `.md` 文件；点击 `./sub/detail.md` 跳转后按 `Cmd+[` 返回、`Cmd+]` 前进；`Cmd+点击` 新标签页打开；验证原生多标签切换与 `Cmd+W` 关闭 |
| `L3-04` | 模块 3.1 / 3.2 | 按 `Cmd+1` / `Cmd+2` 切换文件树与大纲；点击大纲项跳转；按 `Cmd+F` 弹出搜索栏输入关键字并按 `Cmd+G` 跳转 |
| `L3-05` | 模块 3.3 | **原子写入 Live Reload**：打开临时拷贝的 `.md` 并滚动至 50% 位置 → 外部进程模拟编辑器原子替换写入（写临时文件再 `rename` 覆盖）→ 断言 1 秒内渲染出新文案且滚动位置保持；随后外部删除该文件 → 断言页面内容保留且顶部弹出文件已移除提示条 |
| `L3-06` | 模块 5.1 / 5.2 | 执行 `Cmd+Shift+E` 导出 `.docx` 至沙盒临时目录 → 断言目标文件生成且体积 > 10KB；执行导出 PDF → 断言生成有效 PDF（页数 ≥ 1）；执行复制富文本 → 断言 `NSPasteboard` 同时包含 `.html` 与 `.string` |
| `L3-07` | 模块 6.1 | 开启批注模式新增批注 → 关闭并重启 App 重开同一文件 → 断言批注完整恢复，且原 `.md` 文件 `SHA256` 哈希值完全未变（零污染） |
| `L3-08` | 模块 7.2 | 向系统剪贴板写入 Markdown 文本 → 按 `Cmd+Shift+V` → 断言新建「剪贴板预览」标签页并正确渲染，且支持导出 `.docx` |
| `L3-09` | 模块 8 | 打开 `Cmd+,` 偏好设置：修改主题绑定、版心宽度、行号开关、DPI 设置 → 重启 App 断言全部偏好持久化生效；撤销某已授权文件夹后重新打开该目录文件重新提示授权 |

---

### 3.4 L4：发布前专项验收清单（RC Sign-off）

#### A. Finder Quick Look 实测
- [ ] 在系统设置「隐私与安全性 / 扩展 → 快速查看」中可见并启用 `iViewerQuickLook`。
- [ ] 在 Finder 中选中 `F01` / `F03` 按空格键：首帧渲染 **< 300ms**，系统切换浅色/深色外观预览同步适配。
- [ ] 选中 `F07`（5MB 大文档）按空格键：不崩溃、不超时，内存峰值 **< 60MB**，底部出现「在 iViewer 中打开完整文档」提示。
- [ ] 使用 `qlmanage -p fixtures/01-gfm-basics.md` 命令行校验无沙盒拒绝日志（Console.app 无 `Sandbox: deny` 报错）。

#### B. 导出交付物三端兼容验收（针对 `F09` 金样）
- [ ] **Microsoft Word for Mac** 打开导出的 `.docx`：标题层级进入 Word 导航窗格；表格样式清晰；LaTeX 公式**双击可进入 Word 公式编辑器修改**；Mermaid / Vega / 本地图片放大至 200% 无明显锯齿。
- [ ] **Apple Pages** 打开导出的 `.docx`：正常打开无报错，正文与图表排版完整。
- [ ] **LibreOffice Writer** 打开导出的 `.docx`：公式、表格、图片可读无错位。
- [ ] **Preview（预览）** 打开导出的 `.pdf`：无孤行标题、图表/代码块无跨页腰斩、中文与等宽字体清晰嵌入。

#### C. 性能与稳定性压测（Apple Silicon 基准机）
- [ ] **冷启动时间**：从点击图标至 `F01`（10KB）首屏可阅读 **< 500ms**（连续测 5 次取中位数）。
- [ ] **热切换时间**：应用已运行状态下打开新文档 **< 150ms**。
- [ ] **内存占用**：打开常规单文档常驻物理内存（Activity Monitor / Instruments Allocations）**< 150MB**；连续打开关闭 20 个标签页后内存回落无持续泄漏。
- [ ] **空闲 CPU**：静止阅读 1 分钟后 CPU 占用 **< 0.5%**。
- [ ] **大文档压测**：打开 `F07`（5MB）首屏可交互 **< 1.5s**，滚动不掉帧卡死。

#### D. 断网与 Mac App Store 上架终检
- [ ] **完全断网演练**：关闭 Wi-Fi 与有线网络，完整走完打开、`F02` 全图表渲染、`F03` 公式、Lightbox、Remark 批注、Slidev 演示、导出 `.docx` / `.pdf` / `.html`、Quick Look 全流程，Console 无任何网络报错。
- [ ] **Xcode Archive & App Store Connect 预检**：
  - `Hardened Runtime` 开启、签名与 Provisioning Profile 正常；
  - `PrivacyInfo.xcprivacy` 校验通过，App Privacy 填写 `Data Not Collected`；
  - Xcode Organizer `Validate App` 零 Error、零关键 Warning；
  - TestFlight 内部安装至干净 macOS 虚拟机冒烟通过（验证首次安装无开发环境依赖残留）。

---

## 4. PRD 需求全量追溯矩阵

| PRD 模块 | 覆盖的自动化与验收用例 | 责任层 |
| :--- | :--- | :--- |
| 模块 1：文件打开、沙盒授权与工作区导航 | `L3-01`, `L3-02`, `L3-03`, `L1-03` | Native + Sandbox |
| 模块 2：高保真 Markdown 渲染与 6 大图表 | `L2-01` ~ `L2-05`, `L2-13` | Web Engine |
| 模块 3：大纲、检索、Live Reload、阅读记忆 | `L2-06`, `L2-07`, `L3-04`, `L3-05` | Web + Native |
| 模块 4：20+ 主题与排版定制 | `L2-08`, `L3-09` | Web + Native |
| 模块 5：DOCX / PDF / HTML / 富文本 / 分享 | `L2-09`, `L2-10`, `L3-06`, `L4-B` | Web + Native + 人工验稿 |
| 模块 6：Remark 批注与 Slidev 演示 | `L2-11`, `L2-12`, `L3-07` | Web + Native |
| 模块 7：Quick Look 与剪贴板预览 | `L3-08`, `L4-A` | AppEx + Native |
| 模块 8：原生偏好设置与隐私安全 | `L3-09`, `L1-01` ~ `L1-04`, `L4-C`, `L4-D` | Native + CI |
