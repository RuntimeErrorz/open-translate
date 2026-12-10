/**
 * BilingualFlow — Lightweight Multi-Locale UI i18n (zh-CN, zh-TW, en, ja)
 * Supports dynamic UI language override (`auto` uses chrome.i18n / navigator.language).
 */

const zhCN = {
  "app.name": "双语翻译",
  "common.loading": "正在加载…",
  "common.saved": "已自动保存",
  "common.saveFailed": "保存失败",
  "common.none": "无",
  "common.enabled": "启用",
  "common.show": "显示",
  "common.hide": "隐藏",
  "common.add": "添加",
  "common.remove": "删除",
  "common.save": "保存",
  "common.validate": "验证并保存",
  "common.confirm": "确认",
  "common.cancel": "取消",
  "common.close": "关闭",
  "common.copy": "复制",
  "common.copied": "已复制",
  "common.insert": "插入",
  "common.reset": "恢复默认",
  "common.auto": "自动",
  "common.failed": "操作失败",

  "popup.translate": "翻译当前页面",
  "popup.showOriginal": "恢复原文",
  "popup.retranslate": "重新翻译",
  "popup.toggleFailed": "无法在当前页面运行（系统页/受限页面）",
  "popup.service": "翻译服务",
  "popup.targetLanguage": "目标语言",
  "popup.mode": "译文显示模式",
  "popup.theme": "译文样式主题",
  "popup.mask": "译文遮罩（防剧透 / 模糊保护）",
  "popup.immediateEnd": "立即翻译整页到底",
  "popup.currentSite": "当前站点",
  "popup.alwaysTranslate": "总是自动翻译此站点",
  "popup.neverTranslate": "从不翻译此站点",
  "popup.noSite": "当前页面无法配置站点规则",
  "popup.settings": "扩展设置",
  "popup.openSidePanel": "打开侧边栏",
  "popup.clearCache": "清除缓存",
  "popup.clearCacheConfirm": "确认清除 {count} 条本地翻译缓存吗？",
  "popup.cacheCleared": "已清除 {count} 条缓存",
  "popup.stats": "已翻译 {count} 段 · 错误 {errors} 个 · {provider}",
  "popup.statsEmpty": "就绪 · 点击上方按钮或按 {shortcut} 开始翻译",

  "mode.dual": "双语对照",
  "mode.translation": "仅译文（原位替换）",

  "overlay.translatePage": "翻译页面",
  "overlay.restorePage": "恢复原文",
  "overlay.modeDual": "双语模式",
  "overlay.modeOnly": "仅译文模式",
  "overlay.toggleMask": "切换译文遮罩",
  "overlay.immediateEnd": "整页全速翻译到底",
  "overlay.areaTranslate": "选区截图翻译",
  "overlay.openSidePanel": "打开侧边栏",
  "overlay.options": "打开设置",

  "side.translate": "文本翻译",
  "side.chat": "AI 助手",
  "side.page": "当前页面",
  "side.sourceText": "输入或粘贴需要翻译的文本…",
  "side.translateAction": "翻译文本",
  "side.history": "翻译历史",
  "side.noHistory": "暂无翻译历史",
  "side.ask": "向 AI 助手提问，或针对页面内容深入探讨…",
  "side.send": "发送",
  "side.explainSelection": "AI 解释页面选中文字",
  "side.noSelection": "当前网页没有选中文本",
  "side.pageState": "页面翻译状态",
  "side.pageTranslated": "已翻译",
  "side.pageOriginal": "未翻译 / 原文",
  "side.untranslate": "恢复原文",
  "side.aiRefinedTitle": "AI Refined 页面上下文分析",
  "side.aiRefinedEmpty": "当前页面暂无 AI Refined 上下文（可在设置中启用“两阶段精译”）。",
  "side.aiRefinedTheme": "主题：{theme}",
  "side.aiRefinedTerms": "术语 ({count})",

  "selection.translate": "翻译",
  "selection.translating": "翻译中…",
  "selection.failed": "翻译失败",
  "selection.read": "朗读",
  "selection.phonetic": "音标",
  "selection.definition": "词典释义",
  "selection.example": "例句",

  "input.autoTarget": "自动目标：{language}",
  "input.confirmLong": "即将翻译 {count} 个字符，确认继续吗？",
  "input.translating": "正在翻译输入框…",

  "search.bilingualButton": "双语扩展搜索",
  "search.bilingualHint": "使用英文扩展检索结果",

  "options.title": "双语翻译设置",
  "tab.basic": "基础与样式",
  "tab.services": "翻译引擎",
  "tab.features": "交互与隐私",
  "tab.rules": "站点规则",
  "tab.glossary": "领域与术语",
  "tab.shortcuts": "快捷键",
  "tab.data": "缓存与备份",

  "lang.auto": "自动检测",
  "lang.en": "英语",
  "lang.zh-CN": "简体中文",
  "lang.zh-TW": "繁体中文",
  "lang.ja": "日语",
  "lang.ko": "韩语",
  "lang.fr": "法语",
  "lang.de": "德语",
  "lang.es": "西班牙语",
  "lang.ru": "俄语",
  "lang.pt": "葡萄牙语",
  "lang.it": "意大利语",
  "lang.ar": "阿拉伯语",
  "lang.vi": "越南语",
  "lang.th": "泰语",
};

const zhTW = {
  ...zhCN,
  "app.name": "雙語翻譯",
  "common.loading": "載入中…",
  "common.saved": "已自動儲存",
  "common.saveFailed": "儲存失敗",
  "common.none": "無",
  "common.enabled": "啟用",
  "common.show": "顯示",
  "common.hide": "隱藏",
  "common.add": "新增",
  "common.remove": "刪除",
  "common.save": "儲存",
  "common.validate": "驗證並儲存",
  "common.confirm": "確認",
  "common.cancel": "取消",
  "common.close": "關閉",
  "common.copy": "複製",
  "common.copied": "已複製",
  "common.reset": "恢復預設",
  "common.auto": "自動",
  "common.failed": "操作失敗",
  "popup.translate": "翻譯目前頁面",
  "popup.showOriginal": "恢復原文",
  "popup.retranslate": "重新翻譯",
  "popup.toggleFailed": "無法在目前頁面執行",
  "popup.service": "翻譯服務",
  "popup.targetLanguage": "目標語言",
  "popup.mode": "譯文顯示模式",
  "popup.theme": "譯文樣式主題",
  "popup.mask": "譯文遮罩（模糊保護）",
  "popup.immediateEnd": "立即翻譯整頁到底",
  "popup.currentSite": "目前網站",
  "popup.alwaysTranslate": "總是自動翻譯此網站",
  "popup.neverTranslate": "從不翻譯此網站",
  "popup.noSite": "目前頁面無法設定網站規則",
  "popup.settings": "擴充設定",
  "popup.openSidePanel": "開啟側邊欄",
  "popup.clearCache": "清除快取",
  "popup.clearCacheConfirm": "確定要清除 {count} 筆翻譯快取嗎？",
  "popup.cacheCleared": "已清除 {count} 筆快取",
  "popup.stats": "已翻譯 {count} 段 · 錯誤 {errors} 個 · {provider}",
  "popup.statsEmpty": "就緒 · 點擊上方按鈕或按 {shortcut} 開始翻譯",
  "mode.dual": "雙語對照",
  "mode.translation": "僅譯文（原位替換）",
  "overlay.translatePage": "翻譯頁面",
  "overlay.restorePage": "恢復原文",
  "overlay.modeDual": "雙語模式",
  "overlay.modeOnly": "僅譯文模式",
  "overlay.toggleMask": "切換譯文遮罩",
  "overlay.immediateEnd": "整頁全速翻譯到底",
  "overlay.areaTranslate": "選區截圖翻譯",
  "overlay.openSidePanel": "開啟側邊欄",
  "overlay.options": "開啟設定",
  "side.translate": "文字翻譯",
  "side.chat": "AI 助手",
  "side.page": "目前頁面",
  "side.sourceText": "輸入或貼上要翻譯的文字…",
  "side.translateAction": "翻譯文字",
  "side.history": "翻譯紀錄",
  "side.noHistory": "尚無翻譯紀錄",
  "side.ask": "向 AI 助手提問…",
  "side.send": "傳送",
  "side.explainSelection": "AI 解釋選取文字",
  "side.noSelection": "頁面上沒有選取文字",
  "side.pageState": "頁面翻譯狀態",
  "side.pageTranslated": "已翻譯",
  "side.pageOriginal": "未翻譯 / 原文",
  "side.untranslate": "恢復原文",
  "side.aiRefinedTitle": "AI Refined 頁面語境分析",
  "side.aiRefinedEmpty": "目前頁面尚無 AI Refined 語境。",
  "selection.translate": "翻譯",
  "selection.translating": "翻譯中…",
  "selection.failed": "翻譯失敗",
  "selection.read": "朗讀",
  "selection.phonetic": "音標",
  "selection.definition": "詞典釋義",
  "input.autoTarget": "自動目標：{language}",
  "input.confirmLong": "確定要翻譯 {count} 個字元嗎？",
  "options.title": "雙語翻譯設定",
  "tab.basic": "基礎與樣式",
  "tab.services": "翻譯引擎",
  "tab.features": "互動與隱私",
  "tab.rules": "網站規則",
  "tab.glossary": "領域與術語",
  "tab.shortcuts": "快捷鍵",
  "tab.data": "快取與備份",
  "lang.auto": "自動偵測",
  "lang.en": "英語",
  "lang.zh-CN": "簡體中文",
  "lang.zh-TW": "繁體中文",
  "lang.ja": "日語",
  "lang.ko": "韓語",
  "lang.fr": "法語",
  "lang.de": "德語",
  "lang.es": "西班牙語",
  "lang.ru": "俄語",
  "lang.pt": "葡萄牙語",
  "lang.it": "義大利語",
  "lang.ar": "阿拉伯語",
  "lang.vi": "越南語",
  "lang.th": "泰語",
};

const en = {
  "app.name": "Open Translate",
  "common.loading": "Loading…",
  "common.saved": "Saved",
  "common.saveFailed": "Save failed",
  "common.none": "None",
  "common.enabled": "Enabled",
  "common.show": "Show",
  "common.hide": "Hide",
  "common.add": "Add",
  "common.remove": "Remove",
  "common.save": "Save",
  "common.validate": "Validate & Save",
  "common.confirm": "Confirm",
  "common.cancel": "Cancel",
  "common.close": "Close",
  "common.copy": "Copy",
  "common.copied": "Copied",
  "common.insert": "Insert",
  "common.reset": "Reset defaults",
  "common.auto": "Auto",
  "common.failed": "Action failed",

  "popup.translate": "Translate Page",
  "popup.showOriginal": "Show Original",
  "popup.retranslate": "Retranslate",
  "popup.toggleFailed": "Cannot translate this page",
  "popup.service": "Translation Service",
  "popup.targetLanguage": "Target Language",
  "popup.mode": "Display Mode",
  "popup.theme": "Translation Theme",
  "popup.mask": "Blur Mask (Hover to Reveal)",
  "popup.immediateEnd": "Translate Full Page Now",
  "popup.currentSite": "Current Site",
  "popup.alwaysTranslate": "Always translate this site",
  "popup.neverTranslate": "Never translate this site",
  "popup.noSite": "Site rules unavailable on this page",
  "popup.settings": "Settings",
  "popup.openSidePanel": "Open Side Panel",
  "popup.clearCache": "Clear Cache",
  "popup.clearCacheConfirm": "Clear {count} cached translations?",
  "popup.cacheCleared": "Cleared {count} cached entries",
  "popup.stats": "{count} translated · {errors} errors · {provider}",
  "popup.statsEmpty": "Ready · Click Translate or press {shortcut}",

  "mode.dual": "Bilingual Dual",
  "mode.translation": "Translation Only (In-Place)",

  "overlay.translatePage": "Translate Page",
  "overlay.restorePage": "Show Original",
  "overlay.modeDual": "Dual Mode",
  "overlay.modeOnly": "Translation Only",
  "overlay.toggleMask": "Toggle Blur Mask",
  "overlay.immediateEnd": "Translate To End",
  "overlay.areaTranslate": "Screenshot Area OCR",
  "overlay.openSidePanel": "Open Side Panel",
  "overlay.options": "Open Settings",

  "side.translate": "Translate",
  "side.chat": "AI Chat",
  "side.page": "Page",
  "side.sourceText": "Enter text to translate…",
  "side.translateAction": "Translate Text",
  "side.history": "History",
  "side.noHistory": "No translation history yet",
  "side.ask": "Ask a question or discuss page context…",
  "side.send": "Send",
  "side.explainSelection": "Explain Selection",
  "side.noSelection": "No text selected on page",
  "side.pageState": "Page State",
  "side.pageTranslated": "Translated",
  "side.pageOriginal": "Original",
  "side.untranslate": "Restore Original",
  "side.aiRefinedTitle": "AI Refined Page Context",
  "side.aiRefinedEmpty": "No AI Refined context analyzed for this tab yet.",
  "side.aiRefinedTheme": "Theme: {theme}",
  "side.aiRefinedTerms": "Terms ({count})",

  "selection.translate": "Translate",
  "selection.translating": "Translating…",
  "selection.failed": "Translation failed",
  "selection.read": "Read",
  "selection.phonetic": "Phonetic",
  "selection.definition": "Definition",
  "selection.example": "Examples",

  "input.autoTarget": "Auto: {language}",
  "input.confirmLong": "Translate {count} characters?",
  "input.translating": "Translating input…",

  "search.bilingualButton": "Bilingual Search",
  "search.bilingualHint": "Also search with English query",

  "options.title": "Open Translate Settings",
  "tab.basic": "Basic & Styles",
  "tab.services": "Services",
  "tab.features": "Interaction & PII",
  "tab.rules": "Site Rules",
  "tab.glossary": "Experts & Glossary",
  "tab.shortcuts": "Shortcuts",
  "tab.data": "Cache & Backup",

  "lang.auto": "Auto detect",
  "lang.en": "English",
  "lang.zh-CN": "Chinese (Simplified)",
  "lang.zh-TW": "Chinese (Traditional)",
  "lang.ja": "Japanese",
  "lang.ko": "Korean",
  "lang.fr": "French",
  "lang.de": "German",
  "lang.es": "Spanish",
  "lang.ru": "Russian",
  "lang.pt": "Portuguese",
  "lang.it": "Italian",
  "lang.ar": "Arabic",
  "lang.vi": "Vietnamese",
  "lang.th": "Thai",
};

const ja = {
  ...en,
  "app.name": "バイリンガル翻訳",
  "common.loading": "読み込み中…",
  "common.saved": "保存しました",
  "common.saveFailed": "保存に失敗しました",
  "common.none": "なし",
  "common.enabled": "有効",
  "common.show": "表示",
  "common.hide": "非表示",
  "common.add": "追加",
  "common.remove": "削除",
  "common.save": "保存",
  "common.validate": "検証して保存",
  "common.confirm": "確認",
  "common.cancel": "キャンセル",
  "common.close": "閉じる",
  "common.copy": "コピー",
  "common.copied": "コピーしました",
  "common.insert": "挿入",
  "common.reset": "初期化",
  "common.auto": "自動",
  "common.failed": "操作に失敗しました",

  "popup.translate": "ページを翻訳",
  "popup.showOriginal": "原文に戻す",
  "popup.retranslate": "再翻訳",
  "popup.toggleFailed": "このページでは実行できません",
  "popup.service": "翻訳サービス",
  "popup.targetLanguage": "翻訳先の言語",
  "popup.mode": "表示モード",
  "popup.theme": "訳文テーマ",
  "popup.mask": "ぼかしマスク（ホバーで表示）",
  "popup.immediateEnd": "ページ末尾まで一括翻訳",
  "popup.currentSite": "現在のサイト",
  "popup.alwaysTranslate": "常にこのサイトを翻訳",
  "popup.neverTranslate": "このサイトを翻訳しない",
  "popup.noSite": "このページではサイトルールを設定できません",
  "popup.settings": "詳細設定",
  "popup.openSidePanel": "サイドパネルを開く",
  "popup.clearCache": "キャッシュ削除",
  "popup.clearCacheConfirm": "{count} 件のキャッシュを削除しますか？",
  "popup.cacheCleared": "{count} 件のキャッシュを削除しました",
  "popup.stats": "{count} 件翻訳済 · エラー {errors} · {provider}",
  "popup.statsEmpty": "待機中 · ボタンを押すか {shortcut} で翻訳",

  "mode.dual": "対訳（バイリンガル）",
  "mode.translation": "訳文のみ（インプレース）",

  "overlay.translatePage": "ページ翻訳",
  "overlay.restorePage": "原文表示",
  "overlay.modeDual": "対訳モード",
  "overlay.modeOnly": "訳文のみ",
  "overlay.toggleMask": "マスク切替",
  "overlay.immediateEnd": "末尾まで一括翻訳",
  "overlay.areaTranslate": "選択範囲 OCR 翻訳",
  "overlay.openSidePanel": "サイドパネル",
  "overlay.options": "設定を開く",

  "side.translate": "翻訳",
  "side.chat": "AI チャット",
  "side.page": "ページ",
  "side.sourceText": "翻訳するテキストを入力…",
  "side.translateAction": "テキストを翻訳",
  "side.history": "履歴",
  "side.noHistory": "翻訳履歴はまだありません",
  "side.ask": "AI に質問…",
  "side.send": "送信",
  "side.explainSelection": "選択テキストを解説",
  "side.noSelection": "ページ上でテキストが選択されていません",
  "side.pageState": "現在のページ",
  "side.pageTranslated": "翻訳済み",
  "side.pageOriginal": "原文",
  "side.untranslate": "原文に戻す",
  "side.aiRefinedTitle": "AI Refined コンテキスト",
  "side.aiRefinedEmpty": "このページのコンテキスト解析はまだありません。",

  "selection.translate": "翻訳",
  "selection.translating": "翻訳中…",
  "selection.failed": "翻訳に失敗しました",
  "selection.read": "読み上げ",
  "selection.phonetic": "発音記号",
  "selection.definition": "辞書意味",
  "selection.example": "例文",

  "input.autoTarget": "自動: {language}",
  "input.confirmLong": "{count} 文字を翻訳しますか？",
  "input.translating": "入力欄を翻訳中…",

  "search.bilingualButton": "バイリンガル検索",
  "search.bilingualHint": "英語クエリでも同時検索",

  "options.title": "Open Translate 設定",
  "tab.basic": "基本とスタイル",
  "tab.services": "翻訳エンジン",
  "tab.features": "操作とプライバシー",
  "tab.rules": "サイトルール",
  "tab.glossary": "エキスパートと用語",
  "tab.shortcuts": "ショートカット",
  "tab.data": "キャッシュとデータ",

  "lang.auto": "自動検出",
  "lang.en": "英語",
  "lang.zh-CN": "中国語（簡体字）",
  "lang.zh-TW": "中国語（繁体字）",
  "lang.ja": "日本語",
  "lang.ko": "韓国語",
  "lang.fr": "フランス語",
  "lang.de": "ドイツ語",
  "lang.es": "スペイン語",
  "lang.ru": "ロシア語",
  "lang.pt": "ポルトガル語",
  "lang.it": "イタリア語",
  "lang.ar": "アラビア語",
  "lang.vi": "ベトナム語",
  "lang.th": "タイ語",
};

const TABLES = Object.freeze({
  "zh-CN": zhCN,
  "zh-TW": zhTW,
  en,
  ja,
});

let localeOverride = "auto";

export function normalizeUiLocale(value) {
  if (!value || typeof value !== "string") return "zh-CN";
  const locale = value.replaceAll("_", "-").toLowerCase();
  if (locale.startsWith("zh-tw") || locale.startsWith("zh-hk") || locale.startsWith("zh-hant")) {
    return "zh-TW";
  }
  if (locale.startsWith("zh")) return "zh-CN";
  if (locale.startsWith("ja")) return "ja";
  return "en";
}

export function setUiLocaleOverride(locale) {
  localeOverride = locale || "auto";
}

export function currentUiLocale() {
  if (localeOverride && localeOverride !== "auto") {
    return normalizeUiLocale(localeOverride);
  }
  const chromeLang = globalThis.chrome?.i18n?.getUILanguage?.() || globalThis.navigator?.language || "zh-CN";
  return normalizeUiLocale(chromeLang);
}

/**
 * Translate a UI message key and interpolate `{placeholder}` values.
 */
export function t(key, vars = {}, locale = currentUiLocale()) {
  const table = TABLES[locale] || TABLES["zh-CN"];
  let template = table[key] ?? en[key] ?? zhCN[key] ?? key;
  for (const [k, v] of Object.entries(vars || {})) {
    template = template.replaceAll(`{${k}}`, String(v));
  }
  return template;
}

/**
 * Apply i18n text / placeholder / title to all `[data-i18n]` elements in a root.
 */
export function applyI18nToDom(root = document, locale = currentUiLocale()) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  for (const el of root.querySelectorAll("[data-i18n]")) {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key, {}, locale);
  }
  for (const el of root.querySelectorAll("[data-i18n-placeholder]")) {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) el.setAttribute("placeholder", t(key, {}, locale));
  }
  for (const el of root.querySelectorAll("[data-i18n-title]")) {
    const key = el.getAttribute("data-i18n-title");
    if (key) el.setAttribute("title", t(key, {}, locale));
  }
}

export function languageName(code, locale = currentUiLocale()) {
  return t(`lang.${code}`, {}, locale);
}
