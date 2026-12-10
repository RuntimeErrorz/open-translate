# Open Translate — 项目交接与架构总览（HANDOFF）

> **项目路径**：`D:\Extra\open-translate`（零构建纯 ESM Chrome MV3 扩展，可直接从 Chrome / Edge「加载已解压的扩展程序」加载）  
> **参考目标**：官方沉浸式翻译 `v1.35.4` 与开源 TypeScript 重写项目 `D:\Extra\open-immersive-translate`  

---

## 1. 范围边界（严格约定）

- **明确剔除（永不添加）**：`我的账户`（登录/付费/遥测）、`视频字幕`、`AI Write`、`EPUB 阅读器`、`PDF 翻译`、`漫画/图片翻译`。
- **完整超越实现的核心模块**：
  1. **基本与排版样式**：14 语种（`shared/lang.js`）、4 界面语言（`zh-CN`/`zh-TW`/`en`/`ja`，`shared/i18n.js`）、24 套译文主题样式、自定义字体/字号/颜色/行高、任意主题之上叠加模糊遮罩（`Alt+M`）、双击译文在线编辑与 `localStorage` 持久化、立即全页并发翻译到底（`Alt+Shift+Q`）、`<br>` 超长换行自动分段、`pre`/`likePre` 逐行无损翻译、搜索结果页双语扩展增强（Google / Bing / DuckDuckGo）。
  2. **悬浮球与多帧同步**：左右边缘可切换半隐式胶囊、拖拽记忆、悬停展开快捷菜单（双语/正文/遮罩/全速/圈选/侧栏/隐藏）、父子框架 `frameSync` 状态同步。
  3. **鼠标悬停**：单段点按修饰键翻译 + `Alt+H` 临时无按键直接悬停。
  4. **划词、词典与 TTS**：`icon-hover` / `icon-click` / `direct` / `off` 四模式、单英文单词音标与词典释义（`api.dictionaryapi.dev` + 翻译）、Web Speech TTS 朗读及语种音色映射。
  5. **圈选截图 OCR**：按住 `z` 拖选 / `Alt+X` / 悬浮球触发，DPR 高清裁剪 + 视觉模型 OCR。
  6. **输入框翻译**：顶部目标语言悬浮栏、前导 `// 内容` + Enter、`/ja 内容` 语种别名、连按空格、长文本二次确认、`execCommand("insertText")` 现代框架兼容、Busy Lock + `Esc` 中止。
  7. **翻译引擎（38+）**：Google 免费批量 `POST translate_a/t?format=html`、微软必应 Edge Auth HTML v3（失败自动回退 `translatetext`）、Chrome 端侧 `Translator` API、ChatGPT Codex OAuth 设备码登录 + Codex CLI `auth.json` 导入 + `reasoningEffort`、OpenAI 及 14 个主流预设（DeepSeek / OpenRouter / SiliconFlow / 智谱 / Moonshot / Groq / Together / Mistral / Fireworks / xAI / 通义千问 / Ollama / LM Studio）、Azure OpenAI、Claude、Gemini、DeepL / DeepLX、Azure Translator、火山引擎、腾讯 TMT、百度、有道、彩云、阿里、Papago、Yandex、TranSmart、NiuTrans、OpenL、自定义 HTTP JSONPath 与 Mock 引擎；支持语言对校验、LLM 拒答正则触发 `fallbackService` 故障转移。
  8. **AI 专家 / 多术语库 CSV / AI 精翻两阶段高亮**：AI Refined 阶段 1 有界同步等待（上限 2.5s），并在译文 DOM 中用 `.bf-term-highlight` 无损高亮匹配专有名词。
  9. **站点规则体系**：262 个内置非视频高质量规则 + `1.35.4_0` 通用默认配置（`GENERAL_RULE`）、`additional*` 追加合并语义、`selectorMatches` DOM 条件匹配、24h 远程规则 JSON 订阅（`chrome.alarms`）、结构校验器（`validateSiteRules`）、语言白/黑名单及 URL/语种模式映射。
  10. **快捷键、加密备份与流式中断**：10 组可录制应用内快捷键 + Chrome 全局快捷键、PBKDF2-600k + AES-256-GCM 凭据加密、IndexedDB 缓存按 `(service, from, to, variant)` 分库防串扰、Port 长连接 `AbortController` 断线/导航瞬间中止及标签页实时 Badge 计数。

---

## 2. 核心文件结构

| 目录 / 文件 | 职责 |
| --- | --- |
| `manifest.json` | MV3 清单（含 `alarms` 权限、DNR 本地 CORS 规则、全部 `web_accessible_resources`） |
| `shared/lang.js` | 15 语种规范化、双向 `isSameLang`、全 14 语种本地 Script + 停用词检测与网页主语种识别 |
| `shared/i18n.js` | `zh-CN` / `zh-TW` / `en` / `ja` 四语 UI 国际化与 DOM 自动注入 |
| `shared/builtin-rules-generated.js` | 从 `1.35.4_0/default_config.json` 与精选站点列表自动萃取生成的 231 条纯净非视频站点规则 |
| `shared/site-rules.js` | `GENERAL_RULE` + 31 条手调规则 + 231 条生成规则（共 262 条）、`resolveMergedSiteRule`、`validateSiteRules` |
| `shared/constants.js` | `THEMES`(24)、`LANGUAGES`(14)、`OPENAI_PRESETS`(14)、`DEFAULT_CONFIG`、`providers`(38+)、`mergeConfig` |
| `shared/ai-experts.js` / `shared/pii-guard.js` | 9 个内置 AI 专家、多术语库 CSV、本地 PII 脱敏与还原 |
| `background/chatgpt-oauth.js` | OpenAI Codex 设备码登录、Alarm 轮询、JWT 解析、Token 刷新、Codex CLI `auth.json` 导入及 SSE 响应 |
| `background/mt-providers.js` | Bing Edge HTML v3 及全部云端/国内外机器翻译签名与 `custom-http` JSONPath 适配器 |
| `background/remote-rules.js` | 远程站点规则 JSON 订阅、校验与 24h 自动调度 |
| `background/providers.js` | 多引擎统一调度、`fallbackService` 故障转移、拒答过滤、缓存 `variant` 计算、词典查询与侧边栏 AI 对话 |
| `background/service-worker.js` | RPC 路由、`translateStream` / `fetchStream` 双长连接 Port、`AbortController` 追踪、标签页 Badge、Permit Gate |
| `background/cache.js` / `crypto.js` / `permit-gate.js` / `browser-translator.js` | `variant` 隔离 IndexedDB 分库缓存、AES-GCM 加密、并发闸门、Chrome 内置 AI |
| `content/guard.js` | `document_start` 双阶段守卫、跨帧 IO 可见性握手、`BroadcastChannel` 去重 |
| `content/dom-walker.js` | Open Shadow DOM 遍历、Readability 正文评分、16ms 切片异步扫描、`<br>` 分段、`pre` 逐行、`batchPattern`、嵌套 `<span id="N">` |
| `content/inplace-mapper.js` | Token 级结构化原位 `TextNode` 替换与长度倒置守卫 |
| `content/translator.js` | SPA URL 监听、`body` MutationObserver、热重载重译、AI 精翻实时高亮、双击编辑持久化 |
| `content/ui-overlay.js` / `content/selection-translator.js` / `content/input-translator.js` / `content/search-enhancement.js` / `content/screenshot-area.js` / `content/main.js` | 悬浮球、划词+词典+TTS、输入框`//`+目标栏、搜索双语增强、截图 OCR 及跨帧总控 |
| `content/styles.css` | 24 套双语主题 + 排版 CSS 变量 + 模糊遮罩 + 术语高亮 + 暗色模式 |
| `popup/` / `sidepanel/` / `options/` | 快捷弹窗（含站点规则/遮罩/清缓存确认）、三标签侧边栏（翻译+历史 / AI 对话 / 页面与 AI 精翻）、Options V2 |
| `tests/run_tests.mjs` | 15 组全量自动化回归测试（manifest、29 个 JS 语法、DOM/Shadow/OAuth/MT/规则/搜索等） |

---

## 3. 验证命令

```powershell
# 运行全部 15 组自动化回归测试
node "D:\Extra\open-translate\tests\run_tests.mjs"
```
