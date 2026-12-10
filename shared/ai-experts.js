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
    matches: ["x.com", "twitter.com", "reddit.com", "*.reddit.com", "discord.com", "news.ycombinator.com"],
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

export function resolveActiveExpert(config, pageUrl, matchUrlFn) {
  const custom = Array.isArray(config.customExperts) ? config.customExperts : [];
  const all = [...custom, ...BUILTIN_AI_EXPERTS];
  const selectedId = config.activeExpertId || "smart";

  if (selectedId === "smart") {
    if (pageUrl && typeof matchUrlFn === "function") {
      const matched = all.find((e) => e.matches?.length && matchUrlFn(pageUrl, e.matches));
      if (matched) return matched;
    }
    return BUILTIN_AI_EXPERTS[0];
  }

  return all.find((e) => e.id === selectedId) || BUILTIN_AI_EXPERTS[0];
}

export function collectActiveGlossaryEntries(config, pageUrl, matchUrlFn) {
  const entries = [];
  const seen = new Set();

  const addList = (list) => {
    for (const item of list || []) {
      if (!item?.source || !item?.target) continue;
      const key = item.source.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({ source: item.source.trim(), target: item.target.trim() });
    }
  };

  // Legacy flat glossary entries
  addList(config.glossary);

  // Built-in & custom multi-glossaries
  const enabledBuiltinMap = config.builtinGlossaryEnabled || {};
  const allGlossaries = [
    ...(Array.isArray(config.glossaries) ? config.glossaries : []),
    ...BUILTIN_GLOSSARIES.map((g) => ({
      ...g,
      enabled: Object.prototype.hasOwnProperty.call(enabledBuiltinMap, g.id)
        ? Boolean(enabledBuiltinMap[g.id])
        : g.enabled,
    })),
  ];

  for (const g of allGlossaries) {
    if (!g.enabled) continue;
    if (g.matches?.length && pageUrl && typeof matchUrlFn === "function") {
      if (!matchUrlFn(pageUrl, g.matches)) continue;
    }
    addList(g.entries);
  }

  return entries;
}

export function parseGlossaryCsv(csvText) {
  const lines = String(csvText || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const entries = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Handle quoted CSV cells or simple comma/tab separation
    const m = line.match(/^"((?:[^"]|"")*)"\s*,\s*"((?:[^"]|"")*)"$/) || line.match(/^([^,\t]+)[,\t](.+)$/);
    if (!m) continue;
    const source = m[1].replace(/""/g, '"').trim();
    const target = m[2].replace(/""/g, '"').trim();
    if (i === 0 && /^(source|original|原文|术语)$/i.test(source)) continue;
    if (source && target) entries.push({ source, target });
  }
  return entries;
}

export function serializeGlossaryCsv(entries) {
  const esc = (s) => `"${String(s || "").replace(/"/g, '""')}"`;
  const rows = ["source,target", ...(entries || []).map((e) => `${esc(e.source)},${esc(e.target)}`)];
  return rows.join("\n");
}
