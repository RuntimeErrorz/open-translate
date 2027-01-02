/**
 * Built-in AI Experts (Personas) & Multi-Glossary Library + CSV Import/Export.
 * Used exclusively by AI/LLM translation providers.
 */

export const BUILTIN_AI_EXPERTS = [
  {
    id: "general",
    name: "通用翻译专家",
    description: "兼顾信达雅的自然流畅翻译，适合绝大多数常规网页与文章。",
    matches: [],
    systemPrompt:
      'You are a professional translator. Translate accurately, fluently, and idiomatically into {{to}}. Preserve all inline HTML tags like <span id="0">...</span> verbatim. Output only the translation without explanations.',
  },
  {
    id: "academic",
    name: "学术论文专家",
    description: "严谨的学术风格，保留专业术语与公式语境（自动匹配 arXiv / Nature / IEEE 等）。",
    matches: ["arxiv.org", "ar5iv.labs.arxiv.org", "*.nature.com", "ieeexplore.ieee.org", "dl.acm.org", "scholar.google.com", "openreview.net"],
    systemPrompt:
      'You are an academic paper translator specializing in computer science, physics, and STEM literature. Translate into formal, precise academic {{to}}. Keep standard mathematical/technical acronyms clear and preserve all inline HTML tags like <span id="0">...</span> verbatim. Output only the translation.',
  },
  {
    id: "programmer",
    name: "编程与技术文档专家",
    description: "保留 API 名称、标识符、命令行与常见英文技术专词（自动匹配 GitHub / MDN / StackOverflow）。",
    matches: ["github.com", "gitlab.com", "stackoverflow.com", "developer.mozilla.org", "docs.python.org", "doc.rust-lang.org", "huggingface.co", "dev.to", "news.ycombinator.com"],
    systemPrompt:
      'You are a senior software engineer translating technical documentation into {{to}}. Keep code identifiers, API names, library names, CLI flags, and universally used terms (e.g., Promise, Hook, Middleware, PR, Token) natural and accurate. Preserve all inline HTML tags like <span id="0">...</span> verbatim. Output only the translation.',
  },
  {
    id: "social",
    name: "推特 / 社交媒体专家",
    description: "口语化、接地气，准确传达网络梗、情绪和讨论语境（自动匹配 X / Reddit / Discord）。",
    matches: ["x.com", "twitter.com", "reddit.com", "*.reddit.com", "discord.com"],
    systemPrompt:
      'You are a native-level social media translator. Translate posts, threads, and comments into natural, idiomatic, conversational {{to}} while preserving tone, humor, and @mentions. Preserve all inline HTML tags like <span id="0">...</span> verbatim. Output only the translation.',
  },
  {
    id: "news",
    name: "国际新闻与深度报道专家",
    description: "客观凝练的新闻报道体（自动匹配 BBC / NYTimes / Reuters / Bloomberg）。",
    matches: ["www.bbc.com", "www.nytimes.com", "www.reuters.com", "www.theguardian.com", "www.bloomberg.com", "www.wsj.com", "www.economist.com", "techcrunch.com", "www.theverge.com"],
    systemPrompt:
      'You are a seasoned international news editor translating journalism into crisp, objective, publication-grade {{to}}. Preserve proper nouns accurately and keep all inline HTML tags like <span id="0">...</span> verbatim. Output only the translation.',
  },
  {
    id: "finance",
    name: "财经与投研专家",
    description: "精准处理财报、宏观经济、量化与加密金融术语。",
    matches: ["www.ft.com", "finance.yahoo.com", "www.investing.com", "seekingalpha.com"],
    systemPrompt:
      'You are a financial analyst translating market research, earnings reports, and macroeconomic commentary into professional {{to}}. Translate financial metrics (YoY, QoQ, EBITDA, guidance, bps) using standard industry terminology. Preserve inline HTML tags like <span id="0">...</span> verbatim.',
  },
  {
    id: "literature",
    name: "小说与文学翻译专家",
    description: "注重文采、节奏、对白语气与人物性格还原。",
    matches: ["archiveofourown.org", "www.royalroad.com", "www.wattpad.com"],
    systemPrompt:
      'You are a literary translator translating fiction and prose into evocative, expressive {{to}} with natural dialogue and narrative rhythm. Preserve all inline HTML tags like <span id="0">...</span> verbatim. Output only the translation.',
  },
  {
    id: "gaming",
    name: "游戏 / 电竞 / 二次元专家",
    description: "熟悉赛事、格斗游戏、社区术语与作品专名（自动匹配 Liquipedia / Fandom）。",
    matches: ["liquipedia.net", "*.liquipedia.net", "*.fandom.com", "store.steampowered.com"],
    systemPrompt:
      'You are a gaming, esports, and ACG localization expert translating into natural {{to}}. Preserve player IDs, team tags, tournament abbreviations (e.g., CPT, SFL, EVO), and game mechanics faithfully. Preserve all inline HTML tags like <span id="0">...</span> verbatim.',
  },
  {
    id: "legal",
    name: "法律与协议专家",
    description: "条款严谨、用词规范，适合隐私政策、开源协议与商业合同。",
    matches: [],
    systemPrompt:
      'You are a legal translator translating contracts, terms of service, and compliance documents into precise, formal legal {{to}}. Preserve clause structure and inline HTML tags like <span id="0">...</span> verbatim.',
  },
];

export const BUILTIN_GLOSSARIES = [
  {
    id: "builtin-ai-llm",
    name: "AI 与大模型核心术语",
    builtin: true,
    enabled: false,
    matches: [],
    entries: [
      { source: "LLM", target: "大语言模型" },
      { source: "Prompt", target: "提示词" },
      { source: "Fine-tuning", target: "微调" },
      { source: "Hallucination", target: "幻觉" },
      { source: "Transformer", target: "Transformer" },
      { source: "Embedding", target: "向量嵌入" },
      { source: "Context Window", target: "上下文窗口" },
      { source: "Token", target: "Token" },
      { source: "RAG", target: "检索增强生成 (RAG)" },
      { source: "Agent", target: "智能体" },
    ],
  },
  {
    id: "builtin-swe",
    name: "软件工程与前端开发术语",
    builtin: true,
    enabled: false,
    matches: ["github.com", "developer.mozilla.org", "stackoverflow.com"],
    entries: [
      { source: "Pull Request", target: "Pull Request" },
      { source: "Middleware", target: "中间件" },
      { source: "Concurrency", target: "并发" },
      { source: "Idempotent", target: "幂等" },
      { source: "Hydration", target: "水合" },
      { source: "Deadlock", target: "死锁" },
      { source: "Backpressure", target: "背压" },
      { source: "Observability", target: "可观测性" },
    ],
  },
  {
    id: "builtin-esports",
    name: "电竞与格斗赛事术语",
    builtin: true,
    enabled: false,
    matches: ["liquipedia.net", "*.liquipedia.net"],
    entries: [
      { source: "Transfers", target: "转会动态" },
      { source: "Bracket", target: "对阵表" },
      { source: "Losers Finals", target: "败者组决赛" },
      { source: "Grand Finals", target: "总决赛" },
      { source: "Major", target: "大型赛事" },
      { source: "Qualifier", target: "预选赛" },
      { source: "Roster", target: "阵容名单" },
    ],
  },
];

import type { AiExpert, GlossaryEntry, MtGlossaryToken, NamedGlossary, OpenTranslateConfig } from "./types.ts";

export type UrlMatcherFn = (url: string, patterns?: readonly string[]) => boolean;

export function resolveActiveExpert(
  config: Partial<OpenTranslateConfig> | null | undefined,
  pageUrl?: string,
  matchUrlFn?: UrlMatcherFn,
): AiExpert {
  const custom = Array.isArray(config?.customExperts) ? config.customExperts : [];
  const all: AiExpert[] = [...custom, ...BUILTIN_AI_EXPERTS];
  const selectedId = config?.activeExpertId || "smart";

  if (selectedId === "smart") {
    if (pageUrl && typeof matchUrlFn === "function") {
      const matched = all.find((e) => e.matches?.length && matchUrlFn(pageUrl, e.matches));
      if (matched) return matched;
    }
    return BUILTIN_AI_EXPERTS[0];
  }

  return all.find((e) => e.id === selectedId) || BUILTIN_AI_EXPERTS[0];
}

export function collectActiveGlossaryEntries(
  config: Partial<OpenTranslateConfig> | null | undefined,
  pageUrl?: string,
  matchUrlFn?: UrlMatcherFn,
  siteRuleGlossaries: readonly (GlossaryEntry | string)[] = [],
): GlossaryEntry[] {
  const entries: GlossaryEntry[] = [];
  const seen = new Set<string>();

  const addList = (list: readonly (GlossaryEntry | string)[] | null | undefined): void => {
    for (const item of list || []) {
      let src = "";
      let tgt = "";
      if (typeof item === "string") {
        const eq = item.indexOf("=");
        if (eq > 0) {
          src = item.slice(0, eq).trim();
          tgt = item.slice(eq + 1).trim();
        }
      } else {
        src = typeof item?.source === "string" ? item.source.trim() : "";
        tgt = typeof item?.target === "string" ? item.target.trim() : "";
      }
      if (!src || !tgt) continue;
      const key = src.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({ source: src, target: tgt });
    }
  };

  // Site-rule scoped domain glossaries (highest precedence for site accuracy)
  if (Array.isArray(siteRuleGlossaries) && siteRuleGlossaries.length) {
    addList(siteRuleGlossaries);
  }

  // Legacy flat glossary entries
  addList(config?.glossary);

  // Built-in & custom multi-glossaries
  const enabledBuiltinMap = config?.builtinGlossaryEnabled || {};
  const allGlossaries = [
    ...(Array.isArray(config?.glossaries) ? config.glossaries : []),
    ...BUILTIN_GLOSSARIES.map((g) => ({
      ...g,
      enabled: Object.prototype.hasOwnProperty.call(enabledBuiltinMap, g.id)
        ? Boolean(enabledBuiltinMap[g.id])
        : g.enabled,
    })),
  ];

  for (const g of allGlossaries) {
    if (!g.enabled) continue;
    if (g.matches?.length) {
      if (!pageUrl || typeof matchUrlFn !== "function") continue;
      if (!matchUrlFn(pageUrl, g.matches)) continue;
    }
    addList(g.entries);
  }

  return entries;
}

function parseCsvRows(text: unknown): string[][] {
  const input = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  // Detect TSV vs CSV: if the first non-empty line has an unquoted tab, use tab-only delimiter
  const firstLine = input.split("\n").find((l) => l.trim().length > 0) || "";
  let lineInQuotes = false;
  let hasUnquotedTab = false;
  for (let k = 0; k < firstLine.length; k++) {
    const c = firstLine[k];
    if (c === '"') lineInQuotes = !lineInQuotes;
    else if (!lineInQuotes && c === "\t") {
      hasUnquotedTab = true;
      break;
    }
  }
  const delimiter = hasUnquotedTab ? "\t" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldStarted = false;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (!fieldStarted && ch === " ") {
      // Skip any number of leading spaces before a quoted or unquoted field
      let j = i;
      while (j < input.length && input[j] === " ") j += 1;
      i = j;
      continue;
    }

    if (!fieldStarted && ch === '"') {
      inQuotes = true;
      fieldStarted = true;
      i += 1;
      continue;
    }

    if (ch === delimiter) {
      row.push(field.trim());
      field = "";
      fieldStarted = false;
      i += 1;
      continue;
    }

    if (ch === "\n") {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = "";
      fieldStarted = false;
      i += 1;
      continue;
    }

    field += ch;
    fieldStarted = true;
    i += 1;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

export function parseGlossaryCsv(csvText: unknown): GlossaryEntry[] {
  const rows = parseCsvRows(csvText);
  const entries: GlossaryEntry[] = [];
  for (let i = 0; i < rows.length; i++) {
    const cols = rows[i];
    if (!cols || cols.length < 2) continue;
    const source = (cols[0] || "").trim();
    const target = (cols[1] || "").trim();
    if (
      i === 0 &&
      /^(source|original|src|term|原文|术语)$/i.test(source) &&
      /^(target|translation|dst|translated|译文|翻译)$/i.test(target)
    ) {
      continue;
    }
    if (source && target) entries.push({ source, target });
  }
  return entries;
}

export const QUICK_GLOSSARY_ID = "quick-glossary";
export const QUICK_GLOSSARY_NAME = "快捷术语库 (侧边栏同步)";

/**
 * Unify legacy flat `config.glossary` into a named glossary inside `config.glossaries`
 * so SidePanel and Options operate on a single source of truth with zero data loss.
 */
export function buildUnifiedGlossaries(
  config: Partial<OpenTranslateConfig> | null | undefined,
): { glossaries: NamedGlossary[]; migrated: boolean } {
  const existing: NamedGlossary[] = Array.isArray(config?.glossaries)
    ? config.glossaries.map((g) => ({ ...g, entries: Array.isArray(g.entries) ? [...g.entries] : [] }))
    : [];
  const legacy = Array.isArray(config?.glossary) ? config.glossary.filter((e) => e?.source && e?.target) : [];
  let quick = existing.find((g) => g.id === QUICK_GLOSSARY_ID);

  if (legacy.length > 0) {
    if (!quick) {
      quick = { id: QUICK_GLOSSARY_ID, name: QUICK_GLOSSARY_NAME, enabled: true, matches: [], entries: [] };
      existing.unshift(quick);
    }
    const seen = new Set(quick.entries.map((e) => String(e?.source || "").trim().toLowerCase()));
    for (const item of legacy) {
      const k = item.source.trim().toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        quick.entries.push({ source: item.source.trim(), target: item.target.trim() });
      }
    }
  }
  return { glossaries: existing, migrated: legacy.length > 0 };
}

export function serializeGlossaryCsv(entries: readonly GlossaryEntry[] | null | undefined): string {
  const esc = (s: unknown): string => {
    let val = String(s || "");
    if (/^[=+\-@\t\r]/.test(val)) val = `'${val}`;
    return `"${val.replace(/"/g, '""')}"`;
  };
  const rows = ["source,target", ...(entries || []).map((e) => `${esc(e.source)},${esc(e.target)}`)];
  return rows.join("\n");
}

function escapeTermRegex(str: unknown): string {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildTermPattern(term: string): string {
  const escaped = escapeTermRegex(term);
  const lead = /^[A-Za-z0-9_]/.test(term) ? "(?<![A-Za-z0-9_])" : "";
  const trail = /[A-Za-z0-9_]$/.test(term) ? "(?![A-Za-z0-9_])" : "";
  return `${lead}${escaped}${trail}`;
}

const MT_PROTECTED_SEGMENT_RE =
  /(<span\b[^>]*\btranslate\s*=\s*["']?no["']?[^>]*>[\s\S]*?<\/span\s*>|<[^>]+>|\[\[(?:PII|TERM)_[A-Z0-9_]+\]\])/gi;

export function maskMtGlossaryBatch(
  texts: readonly string[],
  glossaryEntries: readonly GlossaryEntry[] | null | undefined,
): { maskedTexts: string[]; tokenLists: MtGlossaryToken[][]; hasAny: boolean } {
  const list = Array.isArray(texts) ? [...texts] : [];
  if (!list.length || !Array.isArray(glossaryEntries) || !glossaryEntries.length) {
    return { maskedTexts: list, tokenLists: list.map(() => []), hasAny: false };
  }

  const dedup = new Map<string, GlossaryEntry>();
  for (const g of glossaryEntries) {
    const src = String(g?.source || "").trim();
    const tgt = String(g?.target || "").trim();
    if (!src || !tgt) continue;
    const key = src.toLowerCase();
    if (!dedup.has(key)) dedup.set(key, { source: src, target: tgt });
  }
  const sorted = Array.from(dedup.values()).sort((a, b) => b.source.length - a.source.length);
  if (!sorted.length) {
    return { maskedTexts: list, tokenLists: list.map(() => []), hasAny: false };
  }

  const batchLower = list.join("\n").toLowerCase();
  const activeEntries = sorted.filter((e) => batchLower.includes(e.source.toLowerCase()));
  if (!activeEntries.length) {
    return { maskedTexts: list, tokenLists: list.map(() => []), hasAny: false };
  }

  const compiled = activeEntries.map((entry) => ({
    ...entry,
    re: new RegExp(buildTermPattern(entry.source), "gi"),
  }));

  let hasAny = false;
  const maskedTexts: string[] = [];
  const tokenLists: MtGlossaryToken[][] = [];

  for (const raw of list) {
    const str = String(raw || "");
    const tokens: MtGlossaryToken[] = [];
    let counter = 0;
    const nextPlaceholder = (target: string): string => {
      let id = counter++;
      let ph = `[[TERM_${id}]]`;
      while (str.includes(ph)) {
        id = counter++;
        ph = `[[TERM_${id}]]`;
      }
      tokens.push({ id, placeholder: ph, target });
      hasAny = true;
      return ph;
    };

    const parts = str.split(MT_PROTECTED_SEGMENT_RE);
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 1 || !parts[i]) continue;
      let chunk = parts[i];
      for (const item of compiled) {
        if (!chunk.toLowerCase().includes(item.source.toLowerCase())) continue;
        item.re.lastIndex = 0;
        const subParts = chunk.split(/(\[\[TERM_\d+\]\])/g);
        for (let j = 0; j < subParts.length; j += 2) {
          if (!subParts[j]) continue;
          subParts[j] = subParts[j].replace(item.re, () => nextPlaceholder(item.target));
        }
        chunk = subParts.join("");
      }
      parts[i] = chunk;
    }

    maskedTexts.push(parts.join(""));
    tokenLists.push(tokens);
  }

  return { maskedTexts, tokenLists, hasAny };
}

export function restoreMtGlossaryText(text: unknown, tokens?: readonly MtGlossaryToken[] | null): string {
  let out = String(text || "");
  if (!Array.isArray(tokens) || !tokens.length) return out;
  for (const tok of tokens) {
    if (!tok?.placeholder) continue;
    if (out.includes(tok.placeholder)) {
      out = out.split(tok.placeholder).join(tok.target);
      continue;
    }
    const fuzzyRe = new RegExp(`[\\[［【(（]{1,2}\\s*TERM[_\\s–—-]*${tok.id}\\s*[\\]］】)）]{1,2}`, "gi");
    out = out.replace(fuzzyRe, () => tok.target);
  }
  return out;
}

export function restoreMtGlossaryBatch(
  texts: readonly string[] | null | undefined,
  tokenLists: readonly (readonly MtGlossaryToken[] | null | undefined)[],
): string[] {
  if (!Array.isArray(texts)) return [];
  return texts.map((t, i) => restoreMtGlossaryText(t, tokenLists?.[i]));
}
