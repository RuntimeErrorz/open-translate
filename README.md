# Open Translate — AI 双语网页翻译扩展（Chrome MV3）

基于现代化 Chrome MV3 架构编写的轻量 TypeScript + `esbuild`（零运行时第三方依赖）双语网页翻译扩展（严格聚焦网页双语与交互工具，不包含账户体系、视频字幕、AI Write、EPUB、PDF 与漫画图片翻译）。

## 核心特性
- **双模式无损核心引擎**：双语对照（继承页面字体、`after`/`before` 位置与 24 套主题）与 Token 级原位 `TextNode` 替换仅译文模式；嵌套 `<span id="N">` 与 `translate="no"` 原子占位符兼顾 Google `format=html`、Bing Edge HTML v3、DeepL 与所有大模型；自动遍历公开 Shadow DOM、Readability 正文评分、SPA 路由监听、16ms 时间切片异步扫描、`<br>` 超长换行拆分、`pre` 逐行翻译与全页极速并发到底（`Alt+Shift+Q`）。
- **两阶段守卫注入（Content Guard）**：`document_start` 轻量守卫与跨帧 `IntersectionObserver` 可见性握手 + `BroadcastChannel` 实例去重。
- **38+ 翻译服务与故障转移**：
  - 免费 / 端侧：Google 批量 `translate_a/t`、Bing Edge Auth HTML v3、Chrome 内置 AI (`Translator` & `LanguageDetector`)
  - 免 Key 账号授权：ChatGPT Codex OAuth 设备码登录 & Codex CLI `auth.json` 导入
  - 大模型与 14 项预设：OpenAI、DeepSeek、OpenRouter、SiliconFlow、智谱清言、Moonshot、Groq、Together、Mistral、Fireworks、xAI、通义千问、Azure OpenAI、Anthropic Claude、Google Gemini、Ollama (`11434`)、LM Studio (`1234`)
  - 云端/自建机翻与自定义：DeepL / DeepLX、Azure Translator、火山、腾讯 TMT、百度、有道、彩云、阿里、Papago、Yandex、TranSmart、NiuTrans、OpenL、自定义 HTTP JSONPath
  - 全局 `fallbackService` 故障转移与 LLM 拒答正则重试
- **交互增强套件**：左/右侧悬浮球、单段悬停（修饰键/`Alt+H`）、划词翻译（4 触发模式 + 英文词典音标释义 + TTS 语音朗读）、输入框翻译（`//` 前缀 + 目标栏 + 三连空格 + `Alt+U` + 长文本确认）、圈选截图 OCR（`z` + 拖拽 / `Alt+X`）、搜索页双语扩展（Google / Bing / DuckDuckGo）、双击译文润色记忆与任意主题模糊遮罩（`Alt+M`）。
- **AI 领域专家、多术语库、两阶段 AI 精翻 & PII 防火墙**：支持 262 条内置规则 + 远程规则 24h 自动订阅、`(service, from, to, variant)` 隔离 IndexedDB 缓存、Port 流式中断、PBKDF2 600k + AES-256-GCM 凭据加密及本地 PII 隐私脱敏。

## 安装与验证
1. 安装开发依赖并构建扩展产物：`npm install` 后运行 `npm run build`（开发监听模式可用 `npm run watch`），产物输出至 `D:\Extra\open-translate\dist`
2. 在 Chrome / Edge 访问 `chrome://extensions/`（或 `edge://extensions/`），开启 **开发者模式**
3. 点击 **加载已解压的扩展程序**，选择 **`D:\Extra\open-translate\dist`**
4. 默认快捷键：`Alt+Q` 切换翻译、`Alt+T` 双语/仅译文、`Alt+W` 全页/正文、`Alt+M` 模糊遮罩、`Alt+Shift+Q` 全页到底、`Alt+H` 直接悬停、`Alt+X` 圈选 OCR、`Alt+U` 翻译输入框、`Alt+S` 双语扩展搜索、`Alt+E` 打开侧边栏
5. 类型检查与回归测试：`npm run typecheck`、`node "D:\Extra\open-translate\tests\run_tests.mjs"`、`node "D:\Extra\open-translate\tests\e2e_browser.mjs"`
