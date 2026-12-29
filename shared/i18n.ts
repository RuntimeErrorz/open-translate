/**
 * Open Translate — Lightweight Multi-Locale UI i18n (zh-CN, zh-TW, en, ja)
 * Supports dynamic UI language override (`auto` uses chrome.i18n / navigator.language).
 */

const zhCN = {
  "app.name": "双语翻译",
  "common.saved": "已自动保存",
  "common.saveFailed": "保存失败",
  "common.hide": "隐藏",
  "common.save": "保存",
  "common.copy": "复制",
  "common.copied": "已复制",
  "common.insert": "插入",
  "common.failed": "操作失败",

  "popup.translate": "翻译当前页面",
  "popup.showOriginal": "恢复原文",
  "popup.toggleFailed": "无法在当前页面运行（系统页/受限页面）",
  "popup.service": "翻译服务",
  "popup.targetLanguage": "目标语言",
  "popup.mode": "显示模式",
  "popup.theme": "译文主题",
  "popup.mask": "模糊遮罩",
  "popup.immediateEnd": "全页翻译到底",
  "popup.currentSite": "当前站点",
  "popup.alwaysTranslate": "自动翻译此站点",
  "popup.neverTranslate": "从不翻译此站点",
  "popup.noSite": "暂不支持当前页面",
  "popup.settings": "全部设置",
  "popup.openSidePanel": "AI 侧边栏",
  "popup.rulePicker": "规则拾取器",
  "popup.clearCache": "清除缓存",
  "popup.clearCacheConfirm": "确认清除 {count} 条本地翻译缓存吗？",
  "popup.cacheCleared": "已清除 {count} 条缓存",
  "popup.stats": "已翻译 {count} 段 · 错误 {errors} 个 · {provider}",

  "mode.dual": "双语对照",
  "mode.translation": "仅译文",

  "overlay.translatePage": "翻译页面 / 恢复原文",
  "overlay.modeDual": "切换双语 / 仅译文",
  "overlay.toggleMask": "切换译文遮罩",
  "overlay.immediateEnd": "整页全速翻译到底",
  "overlay.areaTranslate": "选区截图翻译",
  "overlay.openSidePanel": "打开侧边栏",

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
  "side.rulePicker": "元素诊断 / 拾取规则",
  "side.aiRefinedTitle": "AI Refined 页面上下文分析",
  "side.aiRefinedEmpty": "当前页面暂无 AI Refined 上下文（可在设置中启用“两阶段精译”）。",
  "side.aiRefinedTheme": "主题：{theme}",
  "side.aiRefinedTerms": "术语 ({count})",
  "side.loadFailed": "无法获取当前标签页信息",

  "selection.translating": "翻译中…",
  "selection.failed": "翻译失败",
  "selection.definition": "词典释义",

  "input.confirmLong": "即将翻译 {count} 个字符，确认继续吗？",

  "search.bilingualButton": "双语扩展搜索",

  "rulePicker.title": "站点规则拾取器",
  "rulePicker.hoverHint": "移动鼠标悬停查看诊断 · 点击锁定元素 · 按 Esc 退出",
  "rulePicker.exclude": "排除翻译",
  "rulePicker.stayOriginal": "保持原文",
  "rulePicker.forceInclude": "强制纳入翻译",
  "rulePicker.atomicBlock": "设为整体块",
  "rulePicker.parent": "父元素",
  "rulePicker.child": "子元素",
  "rulePicker.undo": "撤销",
  "rulePicker.copyJson": "复制规则 JSON",
  "rulePicker.exit": "退出",

  "options.title": "双语翻译设置",
  "opt.group.basic": "基础功能",
  "opt.group.entry": "翻译入口",
  "opt.group.service": "服务及能力",
  "opt.group.rules": "规则与操作",
  "opt.group.more": "更多",
  "opt.nav.basic": "通用设置",
  "opt.nav.style": "译文样式",
  "opt.nav.floatBall": "悬浮球",
  "opt.nav.hover": "鼠标悬停",
  "opt.nav.selection": "划词与词典",
  "opt.nav.screenshot": "圈选截图 OCR",
  "opt.nav.inputBox": "输入框翻译",
  "opt.nav.services": "翻译服务",
  "opt.nav.experts": "AI 专家",
  "opt.nav.glossary": "AI 术语库",
  "opt.nav.aiRefined": "AI 精翻",
  "opt.nav.rules": "站点规则",
  "opt.nav.shortcuts": "快捷键",
  "opt.nav.importExport": "导入与导出",
  "opt.nav.about": "关于",
  "opt.nav.developer": "隐私与开发者",
  "opt.searchPlaceholder": "搜索设置项…",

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
  "common.saved": "已自動儲存",
  "common.saveFailed": "儲存失敗",
  "common.hide": "隱藏",
  "common.save": "儲存",
  "common.copy": "複製",
  "common.copied": "已複製",
  "common.insert": "插入",
  "common.failed": "操作失敗",

  "popup.translate": "翻譯目前頁面",
  "popup.showOriginal": "恢復原文",
  "popup.toggleFailed": "無法在目前頁面執行",
  "popup.service": "翻譯服務",
  "popup.targetLanguage": "目標語言",
  "popup.mode": "顯示模式",
  "popup.theme": "譯文主題",
  "popup.mask": "模糊遮罩",
  "popup.immediateEnd": "全頁翻譯到底",
  "popup.currentSite": "目前網站",
  "popup.alwaysTranslate": "自動翻譯此網站",
  "popup.neverTranslate": "從不翻譯此網站",
  "popup.noSite": "暫不支援目前頁面",
  "popup.settings": "全部設定",
  "popup.openSidePanel": "AI 側邊欄",
  "popup.rulePicker": "規則拾取器",
  "popup.clearCache": "清除快取",
  "popup.clearCacheConfirm": "確定要清除 {count} 筆翻譯快取嗎？",
  "popup.cacheCleared": "已清除 {count} 筆快取",
  "popup.stats": "已翻譯 {count} 段 · 錯誤 {errors} 個 · {provider}",

  "mode.dual": "雙語對照",
  "mode.translation": "僅譯文",

  "overlay.translatePage": "翻譯頁面 / 恢復原文",
  "overlay.modeDual": "切換雙語 / 僅譯文",
  "overlay.toggleMask": "切換譯文遮罩",
  "overlay.immediateEnd": "整頁全速翻譯到底",
  "overlay.areaTranslate": "選區截圖翻譯",
  "overlay.openSidePanel": "開啟側邊欄",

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
  "side.rulePicker": "元素診斷 / 拾取規則",
  "side.aiRefinedTitle": "AI Refined 頁面語境分析",
  "side.aiRefinedEmpty": "目前頁面尚無 AI Refined 語境。",
  "side.aiRefinedTheme": "主題：{theme}",
  "side.aiRefinedTerms": "術語 ({count})",
  "side.loadFailed": "無法取得目前分頁資訊",

  "selection.translating": "翻譯中…",
  "selection.failed": "翻譯失敗",
  "selection.definition": "詞典釋義",

  "input.confirmLong": "確定要翻譯 {count} 個字元嗎？",

  "search.bilingualButton": "雙語擴展搜尋",

  "rulePicker.title": "網站規則拾取器",
  "rulePicker.hoverHint": "移動滑鼠懸停檢視診斷 · 點擊鎖定元素 · 按 Esc 退出",
  "rulePicker.exclude": "排除翻譯",
  "rulePicker.stayOriginal": "保持原文",
  "rulePicker.forceInclude": "強制納入翻譯",
  "rulePicker.atomicBlock": "設為整體區塊",
  "rulePicker.parent": "父元素",
  "rulePicker.child": "子元素",
  "rulePicker.undo": "復原",
  "rulePicker.copyJson": "複製規則 JSON",
  "rulePicker.exit": "退出",

  "options.title": "雙語翻譯設定",
  "opt.group.basic": "基礎功能",
  "opt.group.entry": "翻譯入口",
  "opt.group.service": "服務與能力",
  "opt.group.rules": "規則與操作",
  "opt.group.more": "更多",
  "opt.nav.basic": "一般設定",
  "opt.nav.style": "譯文樣式",
  "opt.nav.floatBall": "懸浮球",
  "opt.nav.hover": "滑鼠懸停",
  "opt.nav.selection": "劃詞與詞典",
  "opt.nav.screenshot": "圈選截圖 OCR",
  "opt.nav.inputBox": "輸入框翻譯",
  "opt.nav.services": "翻譯服務",
  "opt.nav.experts": "AI 專家",
  "opt.nav.glossary": "AI 術語庫",
  "opt.nav.aiRefined": "AI 精翻",
  "opt.nav.rules": "網站規則",
  "opt.nav.shortcuts": "快捷鍵",
  "opt.nav.importExport": "匯入與匯出",
  "opt.nav.about": "關於",
  "opt.nav.developer": "隱私與開發者",
  "opt.searchPlaceholder": "搜尋設定項目…",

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
  "common.saved": "Saved",
  "common.saveFailed": "Save failed",
  "common.hide": "Hide",
  "common.save": "Save",
  "common.copy": "Copy",
  "common.copied": "Copied",
  "common.insert": "Insert",
  "common.failed": "Action failed",

  "popup.translate": "Translate Page",
  "popup.showOriginal": "Show Original",
  "popup.toggleFailed": "Cannot translate this page",
  "popup.service": "Translation Service",
  "popup.targetLanguage": "Target Language",
  "popup.mode": "Display Mode",
  "popup.theme": "Translation Theme",
  "popup.mask": "Blur Mask",
  "popup.immediateEnd": "Translate Full Page",
  "popup.currentSite": "Current Site",
  "popup.alwaysTranslate": "Auto-translate site",
  "popup.neverTranslate": "Never translate site",
  "popup.noSite": "Unavailable on this page",
  "popup.settings": "All Settings",
  "popup.openSidePanel": "AI Side Panel",
  "popup.rulePicker": "Rule Picker",
  "popup.clearCache": "Clear Cache",
  "popup.clearCacheConfirm": "Clear {count} cached translations?",
  "popup.cacheCleared": "Cleared {count} cached entries",
  "popup.stats": "{count} translated · {errors} errors · {provider}",

  "mode.dual": "Bilingual",
  "mode.translation": "Translation Only",

  "overlay.translatePage": "Translate / Restore Page",
  "overlay.modeDual": "Toggle Dual / Translation Only",
  "overlay.toggleMask": "Toggle Blur Mask",
  "overlay.immediateEnd": "Translate To End",
  "overlay.areaTranslate": "Screenshot Area OCR",
  "overlay.openSidePanel": "Open Side Panel",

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
  "side.rulePicker": "Inspect / Pick Rule",
  "side.aiRefinedTitle": "AI Refined Page Context",
  "side.aiRefinedEmpty": "No AI Refined context analyzed for this tab yet.",
  "side.aiRefinedTheme": "Theme: {theme}",
  "side.aiRefinedTerms": "Terms ({count})",
  "side.loadFailed": "Unable to read the active tab",

  "selection.translating": "Translating…",
  "selection.failed": "Translation failed",
  "selection.definition": "Definition",

  "input.confirmLong": "Translate {count} characters?",

  "search.bilingualButton": "Bilingual Search",

  "rulePicker.title": "Site Rule Picker",
  "rulePicker.hoverHint": "Hover to diagnose · Click to lock element · Esc to exit",
  "rulePicker.exclude": "Exclude",
  "rulePicker.stayOriginal": "Stay Original",
  "rulePicker.forceInclude": "Force Include",
  "rulePicker.atomicBlock": "Atomic Block",
  "rulePicker.parent": "Parent",
  "rulePicker.child": "Child",
  "rulePicker.undo": "Undo",
  "rulePicker.copyJson": "Copy Rule JSON",
  "rulePicker.exit": "Exit",

  "options.title": "Open Translate Settings",
  "opt.group.basic": "Basics",
  "opt.group.entry": "Triggers",
  "opt.group.service": "Services & AI",
  "opt.group.rules": "Rules & Keys",
  "opt.group.more": "More",
  "opt.nav.basic": "General",
  "opt.nav.style": "Translation Styles",
  "opt.nav.floatBall": "Floating Ball",
  "opt.nav.hover": "Mouse Hover",
  "opt.nav.selection": "Selection & Dictionary",
  "opt.nav.screenshot": "Screenshot OCR",
  "opt.nav.inputBox": "Input Box",
  "opt.nav.services": "Translation Services",
  "opt.nav.experts": "AI Experts",
  "opt.nav.glossary": "AI Glossaries",
  "opt.nav.aiRefined": "AI Refined",
  "opt.nav.rules": "Site Rules",
  "opt.nav.shortcuts": "Shortcuts",
  "opt.nav.importExport": "Import & Export",
  "opt.nav.about": "About",
  "opt.nav.developer": "Privacy & Developer",
  "opt.searchPlaceholder": "Search settings…",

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
  "common.saved": "保存しました",
  "common.saveFailed": "保存に失敗しました",
  "common.hide": "非表示",
  "common.save": "保存",
  "common.copy": "コピー",
  "common.copied": "コピーしました",
  "common.insert": "挿入",
  "common.failed": "操作に失敗しました",

  "popup.translate": "ページを翻訳",
  "popup.showOriginal": "原文に戻す",
  "popup.toggleFailed": "このページでは実行できません",
  "popup.service": "翻訳サービス",
  "popup.targetLanguage": "翻訳先の言語",
  "popup.mode": "表示モード",
  "popup.theme": "訳文テーマ",
  "popup.mask": "ぼかしマスク",
  "popup.immediateEnd": "ページ末尾まで一括翻訳",
  "popup.currentSite": "現在のサイト",
  "popup.alwaysTranslate": "常に翻訳",
  "popup.neverTranslate": "翻訳しない",
  "popup.noSite": "このページでは設定不可",
  "popup.settings": "すべての設定",
  "popup.openSidePanel": "AI サイドパネル",
  "popup.rulePicker": "ルールピッカー",
  "popup.clearCache": "キャッシュ削除",
  "popup.clearCacheConfirm": "{count} 件のキャッシュを削除しますか？",
  "popup.cacheCleared": "{count} 件のキャッシュを削除しました",
  "popup.stats": "{count} 件翻訳済 · エラー {errors} · {provider}",

  "mode.dual": "対訳",
  "mode.translation": "訳文のみ",

  "overlay.translatePage": "ページ翻訳 / 原文表示",
  "overlay.modeDual": "対訳 / 訳文のみ切替",
  "overlay.toggleMask": "マスク切替",
  "overlay.immediateEnd": "末尾まで一括翻訳",
  "overlay.areaTranslate": "選択範囲 OCR 翻訳",
  "overlay.openSidePanel": "サイドパネル",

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
  "side.rulePicker": "要素診断 / ルール選択",
  "side.aiRefinedTitle": "AI Refined コンテキスト",
  "side.aiRefinedEmpty": "このページのコンテキスト解析はまだありません。",
  "side.aiRefinedTheme": "テーマ：{theme}",
  "side.aiRefinedTerms": "用語 ({count})",
  "side.loadFailed": "現在のタブ情報を取得できません",

  "selection.translating": "翻訳中…",
  "selection.failed": "翻訳に失敗しました",
  "selection.definition": "辞書意味",

  "input.confirmLong": "{count} 文字を翻訳しますか？",

  "search.bilingualButton": "バイリンガル検索",

  "rulePicker.title": "サイトルールピッカー",
  "rulePicker.hoverHint": "ホバーで診断 · クリックで固定 · Esc で終了",
  "rulePicker.exclude": "翻訳から除外",
  "rulePicker.stayOriginal": "原文のまま",
  "rulePicker.forceInclude": "強制的に翻訳",
  "rulePicker.atomicBlock": "単一ブロック化",
  "rulePicker.parent": "親要素",
  "rulePicker.child": "子要素",
  "rulePicker.undo": "元に戻す",
  "rulePicker.copyJson": "ルール JSON をコピー",
  "rulePicker.exit": "終了",

  "options.title": "Open Translate 設定",
  "opt.group.basic": "基本機能",
  "opt.group.entry": "翻訳トリガー",
  "opt.group.service": "サービスと AI",
  "opt.group.rules": "ルールと操作",
  "opt.group.more": "その他",
  "opt.nav.basic": "一般設定",
  "opt.nav.style": "訳文スタイル",
  "opt.nav.floatBall": "フローティングボタン",
  "opt.nav.hover": "マウスホバー",
  "opt.nav.selection": "選択翻訳と辞書",
  "opt.nav.screenshot": "範囲選択 OCR",
  "opt.nav.inputBox": "入力欄翻訳",
  "opt.nav.services": "翻訳エンジン",
  "opt.nav.experts": "AI エキスパート",
  "opt.nav.glossary": "AI 用語集",
  "opt.nav.aiRefined": "AI 精訳",
  "opt.nav.rules": "サイトルール",
  "opt.nav.shortcuts": "ショートカット",
  "opt.nav.importExport": "インポート・エクスポート",
  "opt.nav.about": "この拡張について",
  "opt.nav.developer": "プライバシーと開発者",
  "opt.searchPlaceholder": "設定を検索…",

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

import type { UiLocale } from "./types.ts";

const TABLES: Readonly<Record<UiLocale, Record<string, string>>> = Object.freeze({
  "zh-CN": zhCN,
  "zh-TW": zhTW,
  en,
  ja,
});

let localeOverride = "auto";

export function normalizeUiLocale(value: unknown): UiLocale {
  if (!value || typeof value !== "string") return "zh-CN";
  const locale = value.replaceAll("_", "-").toLowerCase();
  if (
    locale.startsWith("zh-tw") ||
    locale.startsWith("zh-hk") ||
    locale.startsWith("zh-mo") ||
    locale.startsWith("zh-hant")
  ) {
    return "zh-TW";
  }
  if (locale.startsWith("zh")) return "zh-CN";
  if (locale.startsWith("ja")) return "ja";
  return "en";
}

export function setUiLocaleOverride(locale: string | null | undefined): void {
  localeOverride = locale || "auto";
}

export function currentUiLocale(): UiLocale {
  if (localeOverride && localeOverride !== "auto") {
    return normalizeUiLocale(localeOverride);
  }
  const chromeLang = globalThis.chrome?.i18n?.getUILanguage?.() || globalThis.navigator?.language || "zh-CN";
  return normalizeUiLocale(chromeLang);
}

/**
 * Translate a UI message key and interpolate `{placeholder}` values.
 */
export function t(
  key: string,
  vars: Record<string, unknown> = {},
  locale: UiLocale | string = currentUiLocale(),
): string {
  const normLocale = (locale in TABLES ? locale : normalizeUiLocale(locale)) as UiLocale;
  const table = TABLES[normLocale] || TABLES["zh-CN"];
  let template = table[key] ?? (en as Record<string, string>)[key] ?? (zhCN as Record<string, string>)[key] ?? key;
  for (const [k, v] of Object.entries(vars || {})) {
    template = template.replaceAll(`{${k}}`, String(v));
  }
  return template;
}

/**
 * Apply i18n text / placeholder / title to all `[data-i18n]` elements in a root.
 */
export function applyI18nToDom(root: ParentNode | null = document, locale: UiLocale = currentUiLocale()): void {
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

export function languageName(code: string, locale: UiLocale = currentUiLocale()): string {
  return t(`lang.${code}`, {}, locale);
}
