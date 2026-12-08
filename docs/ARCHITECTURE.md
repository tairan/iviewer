# iViewer (macOS) v1.0 系统技术架构设计文档

> **关联需求**：[docs/PRD.md](./PRD.md)  
> **合规策略**：路径 B — 全量采用宽松开源协议（MIT / Apache-2.0 / BSD / ISC / Zlib），零 GPL/LGPL/AGPL 依赖，本项目以 **MIT License** 开源并支持 **Mac App Store** 与 **GitHub Releases** 双渠道分发  
> **运行平台**：macOS 13.0+ (Ventura 及以上)，Universal Binary（Apple Silicon + Intel）

---

## 1. 架构设计原则与红线

1. **原生体验优先（Native Shell + Web Engine）**
   - 窗口、多标签页、Proxy Icon、毛玻璃侧栏、菜单栏、快捷键、文件监听、保存/打印面板、沙盒授权全部由 **SwiftUI + AppKit** 原生实现。
   - **WKWebView** 仅承担高保真排版渲染、图表可视化、Lightbox、Slidev 演示及文档转换导出计算，职责边界清晰、内存可控。
2. **100% 离线零网络（Offline-First & Hardened Sandbox）**
   - 主应用因 macOS App Sandbox 下 `WKWebView` 启动 `WebContent` 进程为苹果官方硬性要求，仅声明 `com.apple.security.network.client`（Quick Look 扩展采用 data-based `QLPreviewReply` 无需网络权限），但通过三层纵深防护彻底阻断任何外网流量：
     1. `WKContentRuleList` 引擎级拦截所有 `^https?://.*` 子资源请求；
     2. 严格 CSP：`default-src 'self' iviewer-app: iviewer-local: data: blob:; connect-src 'none';`；
     3. `WKNavigationDelegate` 拦截非 `iviewer-app://` 导航，外部链接交由系统默认浏览器打开。
   - 所有 JS/CSS/字体/WASM 引擎全量预构建至 App Bundle，CI 静态扫描确保 0 条 CDN 外链。
3. **App Sandbox 一等公民**
   - 严禁向 WKWebView 暴露 `file://` URL；本地静态引擎资源与用户本地文档图片分别通过自定义 `WKURLSchemeHandler`（`iviewer-app://` 与 `iviewer-local://`）按白名单流式提供。
4. **Zero-Copyleft 许可证防线**
   - CI 阶段运行自动化 License 白名单审计，仅允许 `MIT / Apache-2.0 / BSD-2-Clause / BSD-3-Clause / ISC / Zlib / CC0-1.0`，任何 GPL/LGPL/AGPL/MPL-only 依赖直接阻断构建。

---

## 2. 系统总体架构

```mermaid
flowchart TB
    subgraph MacOS["macOS 系统生态"]
        Finder["Finder 文件关联 / 拖拽 / 分享"]
        QLHost["Finder Quick Look 宿主"]
        FS["本地文件系统 (FSEvents)"]
        Pasteboard["系统剪贴板 / 打印服务"]
    end

    subgraph AppTarget["Target 1: iViewer.app (SwiftUI + AppKit, App Sandbox)"]
        UI["原生交互层\n• NSWindow 多标签页 & Proxy Icon\n• NavigationSplitView (文件树 / TOC)\n• 原生 Toolbar / 批注抽屉 / 偏好设置"]
        Services["核心系统服务层 (iViewerCore)\n• SandboxVault (Security-Scoped Bookmarks)\n• FileWatcher (父目录监听 + 原子写兼容)\n• AnnotationStore (本地独立 JSON 存储)\n• ExportCoordinator (DOCX/PDF/HTML/富文本)"]
        Bridge["WKWebView 安全桥接层\n• iviewer-app:// (离线静态引擎 Bundle)\n• iviewer-local:// (沙盒校验本地图片/SVG)\n• Typed WKScriptMessageHandler (JSON-RPC)"]
        WebView["WKWebView 渲染容器\n(Offline Web Engine Bundle)"]
    end

    subgraph QLTarget["Target 2: iViewerQuickLook.appex (App Sandbox)"]
        QLProvider["QLPreviewProvider\n(轻量渲染 Bundle < 60MB)"]
    end

    Finder --> UI
    Pasteboard <--> Services
    FS <--> Services
    QLHost --> QLProvider
    UI <--> Services
    UI <--> Bridge
    Services <--> Bridge
    Bridge <--> WebView
```

---

## 3. 工程仓库结构（Monorepo）

采用 **XcodeGen (`project.yml`)** 生成 Xcode 工程，避免多人协作下的 `.xcodeproj` 冲突；Web 引擎由 `pnpm + TypeScript + Vite` 独立维护并自动同步产物至原生资源目录。

```text
iviewer/
├── docs/
│   ├── PRD.md                           # 产品需求与范围基线
│   ├── ARCHITECTURE.md                  # 本技术架构文档
│   └── E2E_ACCEPTANCE_PLAN.md           # E2E 验收规划与测试矩阵
├── fixtures/                            # 统一测试样本库（供 Web & XCUITest & 手动复用）
│   ├── 01-gfm-basics.md
│   ├── 02-diagrams-all.md               # Mermaid / Vega / Graphviz / draw.io / Canvas / Infographic / PlantUML / ECharts / SVG
│   ├── 03-math-latex.md                 # 行内/块级/矩阵/错误降级公式
│   ├── 04-local-assets/                 # 含相对图片与跨文档 .md 链接
│   ├── 05-slidev-deck.md                # Slidev 演示文档
│   ├── 06-xss-security.md               # 恶意脚本与危险协议注入用例
│   ├── 07-large-5mb.md                  # 超长文档性能压测样本
│   └── 08-edge-cases/                   # 空文件、非 UTF-8、断链、损坏图表语法
├── web-engine/                          # 离线前端渲染与导出内核 (MIT)
│   ├── package.json
│   ├── vite.app.config.ts               # 主应用全量 Bundle 构建配置
│   ├── vite.quicklook.config.ts         # Quick Look 轻量 Bundle 构建配置
│   ├── src/
│   │   ├── app/                         # 主应用入口、Bridge 客户端、状态同步
│   │   ├── quicklook/                   # Quick Look 极简入口
│   │   ├── core/
│   │   │   ├── parser.ts                # markdown-it 管线 + Frontmatter + 行号映射
│   │   │   ├── sanitizer.ts             # DOMPurify (Apache-2.0 模式) XSS 净化
│   │   │   ├── toc.ts                   # H1-H6 大纲提取 + Scroll Spy
│   │   │   ├── search.ts                # 页内检索高亮与导航
│   │   │   └── scroll-anchor.ts         # Live Reload 双锚点滚动位置保持
│   │   ├── renderers/                   # 懒渲染引擎插件 (IntersectionObserver + LRU 缓存)
│   │   │   ├── code-shiki.ts            # Shiki 100+ 语言离线高亮
│   │   │   ├── math-katex.ts            # KaTeX 渲染与错误降级
│   │   │   ├── mermaid.ts               # Mermaid 图表
│   │   │   ├── vega.ts                  # Vega / Vega-Lite 数据图表
│   │   │   ├── graphviz.ts              # @viz-js/viz (WASM 离线)
│   │   │   ├── drawio.ts                # 自研 MIT mxGraphModel XML -> SVG 渲染器
│   │   │   ├── canvas.ts                # JSON Canvas 节点连线画布渲染器
│   │   │   ├── infographic.ts           # @antv/infographic 信息图渲染器
│   │   │   ├── plantuml.ts              # 自研 MIT PlantUML 语法到 SVG 渲染器
│   │   │   ├── echarts.ts               # Apache-2.0 ECharts 离线 SVG 渲染器
│   │   │   └── svg.ts                   # fenced SVG 校验、尺寸补全与净化
│   │   ├── features/
│   │   │   ├── lightbox.ts              # 图表/图片缩放平移与 PNG/SVG 导出
│   │   │   ├── remark.ts                # 划词批注 (TextQuoteSelector 锚定)
│   │   │   └── slidev.ts                # Slidev 幻灯片全屏演示视图
│   │   ├── exporter/
│   │   │   ├── docx-builder.ts          # markdown-it AST -> docx 原生文档树
│   │   │   ├── mathml-to-omml.ts        # 自研 MIT MathML -> Word OMML 转换器
│   │   │   ├── diagram-rasterizer.ts    # SVG -> 高清 2x/3x PNG 离屏光栅化
│   │   │   ├── html-standalone.ts       # 单文件内联 HTML 打包导出
│   │   │   └── rich-text.ts             # 剪贴板富文本序列化
│   │   └── themes/                      # 20+ 套内置专业亮/暗主题 CSS Tokens
│   └── tests/                           # Vitest 单元测试 + Playwright (WebKit) E2E
├── macOS/
│   ├── project.yml                      # XcodeGen 工程配置
│   ├── iViewerCore/                     # 共享 Swift Package（零 UI 依赖，高可测性）
│   │   ├── SandboxVault.swift           # Security-Scoped Bookmark 持久化与路径校验
│   │   ├── FileWatcher.swift            # 父目录级监听 + 防抖 + 原子写兼容
│   │   ├── DocumentModel.swift          # 文档状态、历史栈、阅读进度
│   │   ├── AnnotationStore.swift        # 批注本地 JSON 持久化
│   │   ├── WorkspaceTree.swift          # 目录树过滤与加载
│   │   └── BridgeProtocol.swift         # Swift <-> Web 强类型 JSON-RPC 模型
│   ├── iViewer/                         # 主应用 Target (SwiftUI + AppKit)
│   │   ├── App/                         # AppDelegate, WindowController, TabManager, Menus
│   │   ├── Views/                       # MainWindowView, SidebarView, Toolbar, Banner, Settings
│   │   ├── WebView/                     # MarkdownWebView, LocalAssetSchemeHandler, AppBundleSchemeHandler
│   │   ├── Export/                      # ExportCoordinator, PrintCoordinator
│   │   ├── Resources/                   # 打包后的 WebApp Bundle、PrivacyInfo.xcprivacy、Localizable.xcstrings
│   │   └── iViewer.entitlements
│   ├── iViewerQuickLook/                # Quick Look Preview Extension Target
│   │   ├── PreviewProvider.swift
│   │   └── iViewerQuickLook.entitlements
│   ├── iViewerTests/                    # Swift 单元测试 (XCTest)
│   └── iViewerUITests/                  # macOS 端到端 UI 测试 (XCUITest)
└── scripts/
    ├── build-web.sh                     # 构建 Web Bundle 并同步至 macOS/iViewer/Resources
    ├── audit-licenses.mjs               # 自动化许可证白名单审计脚本
    └── verify-mas-bundle.sh             # MAS 产物合规检查（Entitlements/离线/架构）
```

---

## 4. 开源依赖选型与许可证白名单（Verified BOM）

以下核心组件均经过许可证核验，**无任何 GPL / LGPL / AGPL 依赖**：

| 能力领域 | 选型方案 | 许可证 | 选型与合规说明 |
| :--- | :--- | :--- | :--- |
| Markdown 解析 | `markdown-it` + GFM/脚注/任务列表/Alert 插件 | **MIT** | Token AST 清晰，便于同时驱动 HTML 渲染与 `.docx` 导出，原生支持 `token.map` 源码行号映射 |
| Frontmatter 解析 | `yaml` / `gray-matter` 精简解析 | **ISC / MIT** | 无 `eval`，安全解析 YAML 元数据 |
| XSS 净化 | `dompurify` | **Apache-2.0**（双许可择用） | 明确在 NOTICE 中声明选用 Apache-2.0 许可分支 |
| 代码高亮 | `shiki` (Oniguruma WASM 离线打包) | **MIT** | VS Code 级精准语法高亮，支持 100+ 语言离线打包，双主题 CSS Variables 无缝切换 |
| 数学公式渲染 | `katex`（含离线字体） | **MIT**（代码）、**OFL-1.1**（字体） | 渲染极速、体积可控、100% 离线字体内嵌 |
| LaTeX → Word 公式 | `temml` (**MIT**) + **自研 `mathml-to-omml.ts` (MIT)** | **MIT** | **关键避坑**：绕开 `mathml2omml`（LGPL-3.0）；用 `temml` 将 LaTeX 转为标准 MathML，再由自研轻量 TypeScript 转换器映射为 OOXML `<m:oMath>`，原生可编辑 |
| Word 导出 | `docx` | **MIT** | 纯前端生成标准 `.docx`（OOXML），支持自定义样式、原生表格、图片与 `<m:oMath>` 嵌入 |
| Mermaid 图表 | `mermaid` | **MIT** | 完整离线图表渲染，随主题切换 palette |
| Vega / Vega-Lite | `vega` + `vega-lite` + `vega-embed` | **BSD-3-Clause** | 完整数据统计图表离线渲染 |
| Graphviz (DOT) | `@dagrejs/graphlib-dot` + `@dagrejs/dagre` + 自研 SVG 渲染器 | **MIT** | **关键避坑**：`@viz-js/viz` 内嵌 EPL 协议 Graphviz，改为纯 MIT 的 DOT 解析与 Dagre 层次布局渲染为高清 SVG |
| draw.io 图表 | **自研 `drawio.ts` (MIT)**（基于 `pako` MIT/Zlib + `fast-xml-parser` MIT） | **MIT** | **关键避坑**：绕开 `@markdown-viewer/drawio2svg`（GPL-3.0）；解压 `<diagram>` deflate-raw 内容解析 `mxGraphModel` 几何与连线输出高清 SVG（复杂自定义 shape 支持降级提示与源码查看） |
| JSON Canvas | **自研 `canvas.ts` (MIT)** | **MIT** | 规范简单的 JSON Canvas 1.0 格式（nodes + edges），SVG 渲染清晰轻巧且支持节点内 Markdown 渲染 |
| Infographic | `@antv/infographic` | **MIT** | 信息图声明式语法离线渲染 |
| PlantUML | **自研 `plantuml.ts`** + `@dagrejs/dagre` | **MIT** | 离线支持时序、类、活动、状态、用例、组件与思维导图 SVG |
| ECharts | `echarts` + `zrender` | **Apache-2.0 / BSD-3-Clause** | 模块化 SVG 渲染，严格 JSON 解析且禁止网络资源 |
| fenced SVG | **自研 `svg.ts`** + `fast-xml-parser` | **MIT** | XML 校验、尺寸补全与 DOMPurify 净化 |

KaTeX 代码采用 MIT。随包发布的 20 款 KaTeX 字体采用 SIL Open Font License 1.1（OFL-1.1）。该宽松许可证允许随 Mac App Store 应用嵌入、再分发字体；应用和 Quick Look 扩展均附带 `LICENSE` 和 `THIRD_PARTY_NOTICES.txt`，保存版权、保留字体名称和完整条款。OFL 白名单仅适用于经审计的字体文件。审计同时核对构建产物中的独立字体及内嵌字体。

> **许可证自动化闸口**：`scripts/audit-licenses.mjs` 扫描 `web-engine/node_modules` 与 SwiftPM 依赖树，一旦检测到非白名单协议立即 `exit 1`，CI 强制执行。

---

## 5. 核心子系统详细设计

### 5.1 App Sandbox 权限模型（`SandboxVault` + `WKURLSchemeHandler`）

Mac App Store 强制开启 App Sandbox，单文件打开默认无权访问同级图片与相对 `.md` 文件。系统采用「**静默放行已授权路径 + 缺失资源精确引导一键授权**」架构：

```mermaid
sequenceDiagram
    participant User as 用户
    participant Web as WKWebView
    participant Scheme as LocalAssetSchemeHandler
    participant Vault as SandboxVault
    participant UI as 原生授权 Banner

    User->>Web: 双击打开 /docs/guide.md
    Web->>Scheme: 请求 iviewer-local://asset?path=/docs/img/arch.png
    Scheme->>Vault: canAccess("/docs/img/arch.png")?
    alt 父目录已存在有效 Bookmark
        Vault-->>Scheme: 已授权 (startAccessing)
        Scheme-->>Web: 200 OK (image/png 流)
    else 未授权
        Vault-->>Scheme: 403 Forbidden (missingDir: "/docs")
        Scheme-->>Web: 403 + 占位图
        Scheme->>UI: 发送 MissingFolderPermission("/docs")
        UI->>User: 顶部非阻塞 Banner「授权 /docs 目录」
        User->>UI: 点击授权 -> NSOpenPanel 确认
        UI->>Vault: saveSecurityScopedBookmark("/docs")
        Vault-->>Web: reloadLocalAssets() 重载图片
    end
```

- **路径安全校验**：`LocalAssetSchemeHandler` 强制执行 `URL.standardizedFileURL` 解析符号链接与 `..`，确保目标路径严格位于当前文档自身或已授权 Bookmark 目录前缀下，杜绝目录穿越漏洞。
- **引用计数管理**：`SandboxVault` 对每个已启动的 `startAccessingSecurityScopedResource()` 维护引用计数，在应用终止或撤销授权时成对调用 `stopAccessingSecurityScopedResource()`，防止内核资源句柄泄漏。

### 5.2 文件变更监听（`FileWatcher`）与滚动保持

VS Code / Cursor / Vim / Typora 保存文件普遍采用 **原子写入（写临时文件 → `rename` 覆盖目标文件）**，直接监听文件描述符（vnode）会在首次保存后断联。

- **解决策略**：
  1. 监听目标文件的**父目录**（已授权目录优先用 `FSEvents`，单文件场景结合 `NSFilePresenter` + 文件路径 `mtime/size/hash` 轻轮询兜底）；
  2. 200ms 防抖合并连续写入事件，对比内容 SHA-256 哈希，内容无实质变化则忽略；
  3. 区分 **内容变更**（推送 `updateDocument` 热刷新）与 **文件删除/重命名**（保持当前视图不清空，顶部展示温和状态条）。
- **无闪重绘与滚动锚定**：
  - 热刷新前，Web 引擎记录当前视口顶部最接近元素的 `data-source-line` 与像素偏移比例 `offsetRatio`；
  - 渲染图表时按 `hash(diagramType + code + theme)` 命中 **SVG 内存 LRU 缓存**，未变更图表直接复用已生成 SVG，**零闪烁、毫秒级完成重绘**；
  - 渲染后立即按 `data-source-line` + `offsetRatio` 恢复滚动位置，误差 < 1 行。

### 5.3 Native ↔ Web 强类型桥接协议

所有交互通过唯一注册通道 `window.webkit.messageHandlers.iviewerBridge` 与 `window.__IVIEWER__.dispatch(msg)` 通信，禁止任意 `evaluateJavaScript` 字符串拼接防注入：

```typescript
// Native -> Web
type NativeToWebMessage =
  | { type: 'renderDocument'; payload: { docId: string; path: string; baseDir: string; markdown: string; scrollState?: ScrollAnchor; annotations: Annotation[] } }
  | { type: 'updateDocument'; payload: { docId: string; markdown: string } } // 触发热刷新并保持滚动
  | { type: 'setPreferences'; payload: RenderPreferences }                    // 主题/字号/版心/字体/开关
  | { type: 'setViewMode'; payload: { mode: 'rendered' | 'raw' | 'slidev' } }
  | { type: 'setRemarkMode'; payload: { enabled: boolean } }
  | { type: 'search'; payload: { query: string; caseSensitive: boolean; action: 'find' | 'next' | 'prev' | 'clear' } }
  | { type: 'scrollToHeading'; payload: { slug: string } }
  | { type: 'annotationsDidChange'; payload: { docId: string; annotations: Annotation[] } }
  | { type: 'reloadLocalAssets' }
  | { type: 'exportRequest'; requestId: string; payload: { format: 'docx' | 'html' | 'richText'; options: ExportOptions } };

// Web -> Native
type WebToNativeMessage =
  | { type: 'ready' }
  | { type: 'tocUpdated'; payload: { items: TocItem[]; hasSlidev: boolean } }
  | { type: 'activeHeadingChanged'; payload: { slug: string } }
  | { type: 'scrollAnchorChanged'; payload: ScrollAnchor }
  | { type: 'searchResult'; payload: { current: number; total: number } }
  | { type: 'openLink'; payload: { href: string; isExternal: boolean; openInNewTab: boolean } }
  | { type: 'annotationMutated'; payload: { upserts?: Annotation[]; deleted?: string[]; comments?: Record<string, string>; positions?: Record<string, TextPositionSelector> } }
  | { type: 'copyText'; payload: { text: string; html?: string } }
  | { type: 'saveImage'; payload: { filename: string; mimeType: 'image/png' | 'image/svg+xml'; base64: string } }
  | { type: 'exportResponse'; requestId: string; payload: { ok: boolean; mimeType?: string; base64?: string; error?: string } };
```

> **大文件导出传输优化**：`.docx` 含多张高清图表可能达数 MB，桥接支持按 2MB 分块（`exportChunk` + `exportComplete`）流式写入 Swift 侧临时文件再移动至 `NSSavePanel` 目标路径，避免单次 JS-to-Native JSON 序列化内存尖峰。

### 5.4 高保真 `.docx` 导出架构

```mermaid
flowchart LR
    MD["Markdown 源码"] --> Tokens["markdown-it Token AST"]
    Tokens --> Walk["DOCX AST Builder"]
    Theme["当前主题 CSS Tokens\n(字体/字号/色板/间距)"] --> Walk
    Walk -->|"普通段落/标题/列表/表格/引用"| DocxNodes["docx 原生节点"]
    Walk -->|"代码块"| ShikiTokens["Shiki Token 颜色 -> TextRun 着色 + 底纹"]
    Walk -->|"LaTeX 公式"| Temml["temml -> MathML"] --> OMML["自研 mathml-to-omml\n-> Word 原生 <m:oMath>"]
    Walk -->|"6大图表 / 本地图片"| Raster["离屏 SVG -> 2x/3x 高清 PNG"] --> ImgRun["ImageRun (自适应页宽)"]
    DocxNodes & ShikiTokens & OMML & ImgRun --> Packer["docx Packer -> .docx 二进制"]
```

- **原生可编辑公式覆盖范围**：`mathml-to-omml.ts` 完整覆盖分数（`mfrac`）、上下标（`msup`/`msub`/`msubsup`）、根号（`msqrt`/`mroot`）、大型运算符积分求和（`mover`/`munder`/`munderover`）、括号定界符（`mfenced`/`mo`）、矩阵与对齐方程组（`mtable`/`mtr`/`mtd`）、希腊字母与数学字体变体（`mi`/`mn`/`mo`/`mtext`）。对极少数冷门 LaTeX 宏提供自动回退为高清图片，保证导出 100% 不失败。

### 5.5 Remark 批注零污染存储与重锚定

- 原 `.md` 文件始终只读，绝不写入注释标记。
- 批注以 JSON 独立存储在沙盒 `Application Support/iViewer/annotations/<sha256(filePath)>.json`：
  - 每条批注记录 W3C Web Annotation 标准结构：`TextQuoteSelector { exact, prefix, suffix }` + `TextPositionSelector { start, end }` + `comment` + `createdAt`。
  - 当文档在外部编辑器修改并触发 Live Reload 时，先按 `TextPositionSelector` 精确匹配，若偏移则按 `prefix + exact + suffix` 模糊重锚定，确保批注在文档微调后不丢失。

### 5.6 Finder Quick Look 扩展架构（`iViewerQuickLook.appex`）

- 继承 `QLPreviewProvider` 并实现 `providePreview(for request: QLFilePreviewRequest)`，采用 **data-based HTML preview**（返回 `QLPreviewReply(dataOfContentType: .html, ...)`）或轻量视图，无需启动完整主应用。
- 打包独立裁剪的 `quicklook-bundle`：仅包含 `markdown-it` + 核心主题 CSS（自动适配 `prefers-color-scheme`）+ 轻量代码高亮 + KaTeX，**剔除 Mermaid/Vega/Graphviz 等重型运行时**（对图表块展示优雅的代码预览卡片），严格控制在 **< 300ms 首帧、< 60MB 内存**，杜绝被 macOS Quick Look 守护进程强杀。
- 文件体积超过 **200KB** 时仅渲染前 200KB 并在底部附加引导提示「文档较大，按回车或双击在 iViewer 中查看完整内容与图表」。

---

## 6. Mac App Store 权限与安全配置清单

### 主应用 `iViewer.entitlements`
```xml
<dict>
    <key>com.apple.security.app-sandbox</key>
    <true/>
    <key>com.apple.security.network.client</key>
    <true/>
    <key>com.apple.security.files.user-selected.read-write</key>
    <true/>
    <key>com.apple.security.files.bookmarks.app-scope</key>
    <true/>
    <key>com.apple.security.print</key>
    <true/>
</dict>
```
> 注意：`com.apple.security.network.client` 仅为 macOS App Sandbox 中 `WKWebView` 派生 `WebContent` 进程所需的 Apple 官方最低权限，**不包含** `network.server`；实际零外网流量由 `WKContentRuleList` + CSP `connect-src 'none'` + `WKNavigationDelegate` 三层强制保证；同时配备 `PrivacyInfo.xcprivacy`（声明无追踪、无数据收集）。

### Quick Look 扩展 `iViewerQuickLook.entitlements`
```xml
<dict>
    <key>com.apple.security.app-sandbox</key>
    <true/>
</dict>
```

---

## 7. 分阶段实现顺序（确保每阶段可独立验证）

1. **Phase 1 — 脚手架与合规基座**：初始化 `web-engine` + `macOS` (XcodeGen) + `fixtures/` + `scripts/audit-licenses.mjs`，打通 Swift ↔ WKWebView 离线双向通信与 `iviewer-app://` / `iviewer-local://` 协议。
2. **Phase 2 — 核心阅读与全量渲染引擎**：落地 GFM、Shiki、KaTeX、6 大图表懒渲染、Lightbox、20+ 亮/暗主题、TOC Scroll Spy、`Cmd+F` 检索、源码视图。
3. **Phase 3 — 原生工作台与沙盒闭环**：多标签页/Proxy Icon、工作区目录树、Security-Scoped Bookmark 授权 Banner、父目录 FSEvents Live Reload（保持滚动）、历史导航、剪贴板预览、偏好设置。
4. **Phase 4 — 高保真导出、批注、演示与 Quick Look**：`.docx`（含 `mathml-to-omml` + 高清图表光栅化）、PDF/打印优化、独立 HTML、富文本复制、Remark 批注、Slidev 演示、`iViewerQuickLook.appex`。
5. **Phase 5 — E2E 全量验收与 MAS 打包验证**：执行 [docs/E2E_ACCEPTANCE_PLAN.md](./E2E_ACCEPTANCE_PLAN.md) 全量门禁，完成性能调优、Universal Archive 与 Transporter 校验。
