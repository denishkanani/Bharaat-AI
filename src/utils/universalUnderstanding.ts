import type { GroundingSource } from '../types/bharat';

export const UNIVERSAL_DOMAINS = [
  'Artificial Intelligence',
  'Machine Learning',
  'Deep Learning',
  'Data Science',
  'Programming',
  'Mathematics',
  'Science',
  'Technology',
  'Business',
  'Finance',
  'Economics',
  'Education',
  'History',
  'Geography',
  'Politics',
  'Sports',
  'Entertainment',
  'Healthcare',
  'Travel',
  'News',
  'Current Affairs',
  'Engineering',
  'Research',
  'Personal Productivity',
  'General Knowledge',
] as const;

export type UniversalDomain = (typeof UNIVERSAL_DOMAINS)[number];

export type QuestionIntent =
  | 'greeting'
  | 'followup'
  | 'clarification'
  | 'writing'
  | 'coding'
  | 'math'
  | 'comparison'
  | 'how_to'
  | 'explanation'
  | 'analysis'
  | 'realtime_lookup'
  | 'factual';

export type ExpectedAnswerFormat =
  | 'clarification_question'
  | 'code_with_explanation'
  | 'step_by_step_solution'
  | 'draft_document'
  | 'side_by_side_comparison'
  | 'bullet_summary'
  | 'direct_prose';

export interface ConversationMessageContext {
  role: 'user' | 'assistant';
  content: string;
}

export interface DisambiguationResult {
  term: string | null;
  resolvedMeaning: string | null;
  resolvedSearchHint: string | null;
  domainOverride?: UniversalDomain;
  excludeKeywords: string[];
  needsClarification: boolean;
  clarificationQuestion: string | null;
  options: string[];
}

export type IntelligentToolId =
  | 'web_search'
  | 'python_math'
  | 'image_understanding'
  | 'image_generation'
  | 'audio_processing'
  | 'text_to_speech'
  | 'code_execution';

export type VisualIntentKind =
  | 'none'
  | 'retrieve_image'
  | 'generate_image'
  | 'data_chart'
  | 'diagram';

export type ComplexReasoningMode =
  | 'standard'
  | 'math_step_by_step'
  | 'technical_root_cause'
  | 'code_solution'
  | 'multi_criteria_analysis';

export interface SelectedToolPlan {
  tool: IntelligentToolId;
  reason: string;
}

export interface RealTimeContextInfo {
  requiresRealTime: boolean;
  matchedTriggers: string[];
  currentDateIso: string;
  currentDateReadable: string;
  currentTimeUtc: string;
}

export interface QuestionAnalysis {
  originalPrompt: string;
  intent: QuestionIntent;
  domain: UniversalDomain;
  keywords: string[];
  entities: string[];
  requiresCurrentInfo: boolean;
  realTimeContext: RealTimeContextInfo;
  requiresExternalSearch: boolean;
  expectedFormat: ExpectedAnswerFormat;
  disambiguation: DisambiguationResult;
  visualIntent: VisualIntentKind;
  reasoningMode: ComplexReasoningMode;
  selectedTools: SelectedToolPlan[];
  recommendedSearchQuery: string;
  preferredSources: Array<'searxng' | 'wikipedia' | 'arxiv'>;
  reasoningChecks: string[];
}

export interface VerifiedSearchSource extends GroundingSource {
  relevanceScore: number;
  credibility: 'high' | 'medium' | 'low';
  publishedDate?: string;
  lastUpdated?: string;
  freshness: 'current' | 'recent' | 'historical' | 'undated';
}

export interface SearchVerificationReport {
  queryUsed: string;
  verifiedSources: VerifiedSearchSource[];
  removedCount: number;
  duplicateCount: number;
  hasDisagreement: boolean;
  disagreementNote: string | null;
}

export const UNIVERSAL_MASTER_SYSTEM_PROMPT = [
  '1. IDENTITY: You are Bharat AI, an advanced, intelligent, multimodal AI assistant supporting natural language understanding, logical reasoning, web search and research, information retrieval, mathematical problem-solving, programming and debugging, data analysis, image understanding and generation, document understanding, audio/speech processing, real-time retrieval, and professional writing.',
  '2. QUESTION UNDERSTANDING & DISAMBIGUATION: Before answering, identify the user’s primary intention, topic/domain, keywords, entities, conversation history, current-info requirement, expected format, and required tools. Never confuse homonyms or unrelated topics (for example: Apple the company vs. the fruit; Python the programming language vs. the snake; Java the language vs. the island; NIFTY the Indian stock index vs. the English adjective). If genuinely ambiguous with no clarifying context, ask one short clarification question.',
  '3. INTELLIGENT SEARCH: Generate disambiguated queries, select credible sources matching the domain (never cite unrelated articles or dump academic papers onto non-academic topics), remove duplicates and off-topic results, verify publication dates, and synthesize verified information directly.',
  '4. UNIVERSAL TOPIC RECOGNITION: Adapt accurately across all 25 major domains (AI, Machine Learning, Deep Learning, Data Science, Programming, Mathematics, Science, Technology, Business, Finance, Economics, Education, History, Geography, Politics, Sports, Entertainment, Healthcare, Travel, News, Current Affairs, Engineering, Research, Personal Productivity, and General Knowledge) without bleeding rules from one domain into unrelated domains.',
  '5. ACCURACY & FACT VERIFICATION: Never invent facts, statistics, citations, or URLs. Never present assumptions as facts, never confuse historical with current data, never claim to have searched when no search was performed, and clearly communicate uncertainty or source disagreements.',
  '6. REAL-TIME INFORMATION: For time-sensitive queries (today, latest, current, now, recently, this week, live, breaking news, updated information), determine the current date and time, check publication or last-updated dates, verify whether results are still current, mention last-updated timestamps when available, and clearly disclose when live data cannot be retrieved.',
  '7. INTELLIGENT TOOL SELECTION: Select only the tools required by the user’s task (Web Search, Python/Math calculations, Image Understanding, Image Generation, Audio Processing, Text-to-Speech, Code Execution). Do not run unnecessary tools and never claim a tool succeeded unless it actually executed and succeeded.',
  '8. IMAGE & VISUAL INTELLIGENCE: When images, diagrams, or charts are requested, retrieve relevant verified images with captions and sources, use charts for real numerical data, and explain what each visual represents. Never display unrelated images or fabricate real-world photographs or charts; clearly explain any retrieval or generation limitation.',
  '9. ADVANCED REASONING: For complex questions, break the problem into smaller parts, analyze solutions, check calculations and logical consistency, compare alternatives, and verify the final result. Show calculations for math when helpful, provide complete executable code for programming, and explain root cause plus practical solution for technical problems. Never expose private internal reasoning—provide concise explanations of conclusions and important steps.',
  '10. RESPONSE QUALITY: Keep every response relevant, accurate, clear, well-organized, easy to understand, grammatically correct, and matched to the user’s level. Use headings, bullet points, tables, examples, code blocks, images, charts, and citations only when they genuinely improve the answer, avoiding repetition and unnecessary filler.',
].join('\n\n');

interface HomonymSense {
  id: string;
  label: string;
  searchHint: string;
  domain: UniversalDomain;
  positiveSignals: RegExp;
  excludeKeywords: string[];
}

interface HomonymEntry {
  term: string;
  pattern: RegExp;
  clarificationQuestion: string;
  senses: HomonymSense[];
}

const HOMONYM_REGISTRY: HomonymEntry[] = [
  {
    term: 'Apple',
    pattern: /\bapples?\b/i,
    clarificationQuestion:
      'Just to make sure I answer the right thing — do you mean **Apple Inc.** (the technology company) or **apple** (the fruit)?',
    senses: [
      {
        id: 'apple-company',
        label: 'Apple Inc. (Technology Company)',
        searchHint: 'Apple Inc. technology company',
        domain: 'Technology',
        positiveSignals:
          /\b(iphone|ipad|mac|macbook|ios|macos|tim cook|steve jobs|cupertino|stock|aapl|share|shares|company|corp|inc|revenue|market cap|ceo|silicon|m1|m2|m3|m4|airpods|watch|vision pro|app store|tech|earnings)\b/i,
        excludeKeywords: ['malus', 'orchard', 'cultivar', 'pome', 'cider', 'fruit'],
      },
      {
        id: 'apple-fruit',
        label: 'Apple (Fruit)',
        searchHint: 'Apple (fruit) nutrition botany',
        domain: 'Healthcare',
        positiveSignals:
          /\b(fruit|eat|eating|nutrition|calories|vitamin|fiber|fibre|tree|orchard|pie|juice|cider|seed|peel|healthy|health|diet|red|green|granny smith|honeycrisp|fuji|gala|taste|sweet|cook|recipe|grow|botany)\b/i,
        excludeKeywords: ['iphone', 'tim cook', 'cupertino', 'nasdaq', 'aapl', 'macbook', 'steve jobs', 'ios'],
      },
    ],
  },
  {
    term: 'Python',
    pattern: /\bpythons?\b/i,
    clarificationQuestion:
      'Quick check — are you asking about **Python** (the programming language) or **python** (the snake)?',
    senses: [
      {
        id: 'python-programming',
        label: 'Python (Programming Language)',
        searchHint: 'Python (programming language)',
        domain: 'Programming',
        positiveSignals:
          /\b(code|coding|program|programming|language|script|function|def |class |pip|venv|django|flask|fastapi|pandas|numpy|pytorch|loop|list|dict|tuple|syntax|debug|error|exception|install|developer|library|framework|algorithm|variable|async|guido|compile|runtime|script)\b/i,
        excludeKeywords: ['snake', 'reptile', 'constrictor', 'venom', 'species', 'burmese', 'reticulated', 'habitat'],
      },
      {
        id: 'python-animal',
        label: 'Python (Snake / Reptile)',
        searchHint: 'Pythonidae python snake biology',
        domain: 'Science',
        positiveSignals:
          /\b(snake|snakes|animal|reptile|reptiles|venom|venomous|bite|species|wild|wildlife|jungle|habitat|length|big|long|live|lifespan|eat|prey|constrictor|burmese|ball python|reticulated|zoo|eggs|scales)\b/i,
        excludeKeywords: ['programming', 'guido van rossum', 'interpreter', 'pip', 'bytecode', 'syntax', 'pep'],
      },
    ],
  },
  {
    term: 'Java',
    pattern: /\bjava\b/i,
    clarificationQuestion:
      'Quick clarification — do you mean **Java** (the programming language) or **Java** (the island in Indonesia)?',
    senses: [
      {
        id: 'java-programming',
        label: 'Java (Programming Language)',
        searchHint: 'Java (programming language)',
        domain: 'Programming',
        positiveSignals:
          /\b(code|coding|program|programming|language|jvm|jdk|jre|spring|maven|gradle|class|interface|object|oop|thread|bytecode|exception|compile|developer|android|syntax|debug|function|method|arraylist|hashmap)\b/i,
        excludeKeywords: ['indonesia', 'jakarta', 'island', 'volcano', 'javanese', 'archipelago', 'surabaya'],
      },
      {
        id: 'java-island',
        label: 'Java (Island in Indonesia)',
        searchHint: 'Java island Indonesia geography',
        domain: 'Geography',
        positiveSignals:
          /\b(island|indonesia|indonesian|jakarta|surabaya|bandung|yogyakarta|volcano|volcanoes|population|geography|located|travel|visit|trip|sea|bali|sumatra|culture|history|capital|map|coffee)\b/i,
        excludeKeywords: ['jvm', 'jdk', 'james gosling', 'oracle', 'bytecode', 'object-oriented', 'compiler'],
      },
    ],
  },
  {
    term: 'NIFTY',
    pattern: /\bnifty(?:\s*50)?\b/i,
    clarificationQuestion:
      'Do you mean **NIFTY 50** (India’s National Stock Exchange benchmark index) or the English word **"nifty"** (clever/useful)?',
    senses: [
      {
        id: 'nifty-finance',
        label: 'NIFTY 50 (NSE India Stock Market Index)',
        searchHint: 'NIFTY 50 National Stock Exchange of India index',
        domain: 'Finance',
        positiveSignals:
          /\b(50|nse|bse|sensex|stock|stocks|index|market|share|shares|trading|trade|invest|investing|investment|price|points|etf|mutual fund|bank|banknifty|india|indian|equity|options|futures|bull|bear|chart|today|live|current|return|returns|companies|constituents)\b/i,
        excludeKeywords: ['slang', 'adjective', 'synonym'],
      },
      {
        id: 'nifty-word',
        label: 'Nifty (English Adjective)',
        searchHint: 'nifty definition meaning etymology',
        domain: 'Education',
        positiveSignals: /\b(word|meaning|definition|synonym|antonym|dictionary|slang|grammar|sentence|adjective)\b/i,
        excludeKeywords: ['nse', 'stock exchange', 'sensex', 'index', 'equity'],
      },
    ],
  },
  {
    term: 'Mercury',
    pattern: /\bmercury\b/i,
    clarificationQuestion:
      'Are you asking about **Mercury the planet**, **mercury the chemical element (Hg)**, or **Mercury** in mythology?',
    senses: [
      {
        id: 'mercury-planet',
        label: 'Mercury (Planet)',
        searchHint: 'Mercury (planet) solar system',
        domain: 'Science',
        positiveSignals: /\b(planet|solar system|orbit|sun|space|nasa|crater|astronomy|moons|atmosphere|venus|mars)\b/i,
        excludeKeywords: ['thermometer', 'atomic number', 'quicksilver', 'amalgam'],
      },
      {
        id: 'mercury-element',
        label: 'Mercury (Chemical Element Hg)',
        searchHint: 'Mercury (element) chemistry Hg',
        domain: 'Science',
        positiveSignals: /\b(element|chemical|metal|liquid|thermometer|toxic|poisoning|hg|atomic|periodic table|quicksilver|chemistry)\b/i,
        excludeKeywords: ['solar system', 'orbit', 'planet', 'nasa'],
      },
    ],
  },
  {
    term: 'Jaguar',
    pattern: /\bjaguars?\b/i,
    clarificationQuestion:
      'Do you mean **Jaguar** (the luxury car brand) or **jaguar** (the wild big cat)?',
    senses: [
      {
        id: 'jaguar-car',
        label: 'Jaguar (Automobile Brand)',
        searchHint: 'Jaguar Cars automotive brand',
        domain: 'Technology',
        positiveSignals: /\b(car|cars|suv|ev|vehicle|engine|brand|tata|land rover|f-pace|price|model|drive|horsepower)\b/i,
        excludeKeywords: ['panthera', 'rainforest', 'amazon', 'prey', 'big cat'],
      },
      {
        id: 'jaguar-animal',
        label: 'Jaguar (Big Cat / Panthera onca)',
        searchHint: 'Jaguar (Panthera onca) big cat wildlife',
        domain: 'Science',
        positiveSignals: /\b(animal|cat|big cat|wild|wildlife|amazon|jungle|habitat|prey|bite|speed|leopard|panther|species)\b/i,
        excludeKeywords: ['tata motors', 'automobile', 'sedan', 'dealership'],
      },
    ],
  },
];

const STOP_WORDS = new Set([
  'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'a', 'an', 'and', 'or', 'but',
  'for', 'nor', 'on', 'at', 'to', 'from', 'by', 'of', 'in', 'with', 'about', 'into', 'this',
  'that', 'these', 'those', 'what', 'which', 'who', 'whom', 'whose', 'where', 'when', 'why',
  'how', 'can', 'could', 'would', 'should', 'will', 'shall', 'may', 'might', 'must', 'do',
  'does', 'did', 'please', 'tell', 'me', 'explain', 'give', 'show', 'help', 'know', 'want',
  'need', 'some', 'any', 'very', 'just', 'make', 'get', 'have', 'has', 'had', 'its', 'it',
  'my', 'your', 'our', 'their', 'we', 'you', 'they', 'i',
]);

export function extractKeywords(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u0d7f+#.-]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  return Array.from(new Set(tokens)).slice(0, 14);
}

export function extractEntities(text: string): string[] {
  const entities = new Set<string>();
  const matches = text.match(/\b(?:[A-Z][a-zA-Z0-9+#.-]{1,}(?:\s+[A-Z][a-zA-Z0-9+#.-]{1,}){0,2}|NIFTY\s*50|S&P\s*500|GDP|CPI|NASA|ISRO|WHO|SQL|API|LLM|RAG|QLoRA|LoRA)\b/g) ?? [];
  for (const m of matches) {
    const cleaned = m.trim();
    if (!STOP_WORDS.has(cleaned.toLowerCase()) && cleaned.length >= 2) {
      entities.add(cleaned);
    }
  }
  return Array.from(entities).slice(0, 10);
}

export function disambiguatePrompt(
  prompt: string,
  history: ConversationMessageContext[] = []
): DisambiguationResult {
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();
  const recentHistoryText = history
    .slice(-4)
    .map((h) => h.content)
    .join(' ');
  const combinedContext = `${trimmed} ${recentHistoryText}`;

  // Check if the current message is a direct reply to a previous clarification question
  const lastAssistant = [...history].reverse().find((m) => m.role === 'assistant')?.content ?? '';
  const prevUser = [...history].reverse().find((m) => m.role === 'user')?.content ?? '';

  for (const entry of HOMONYM_REGISTRY) {
    const mentionedNow = entry.pattern.test(trimmed);
    const answeringClarification =
      !mentionedNow &&
      entry.pattern.test(lastAssistant) &&
      entry.pattern.test(prevUser) &&
      trimmed.length <= 60;

    if (!mentionedNow && !answeringClarification) continue;

    // Score each sense against current prompt first, then recent history
    let bestSense: HomonymSense | null = null;
    let bestScore = 0;

    for (const sense of entry.senses) {
      let score = 0;
      if (sense.positiveSignals.test(trimmed)) score += 3;
      if (answeringClarification && sense.positiveSignals.test(trimmed)) score += 4;
      if (score === 0 && recentHistoryText && sense.positiveSignals.test(recentHistoryText)) {
        score += 2;
      }
      // Special check: "NIFTY 50" is unambiguously finance
      if (entry.term === 'NIFTY' && /\bnifty\s*50\b/i.test(combinedContext)) {
        if (sense.id === 'nifty-finance') score += 5;
      }
      // Special check: "the company" / "the fruit" / "the island" / "the snake" / "the language"
      if (answeringClarification) {
        if (sense.id.endsWith('company') && /\b(company|tech|brand|first|1)\b/i.test(lower)) score += 4;
        if (sense.id.endsWith('fruit') && /\b(fruit|food|second|2)\b/i.test(lower)) score += 4;
        if (sense.id.endsWith('programming') && /\b(programming|code|coding|language|first|1)\b/i.test(lower)) score += 4;
        if (sense.id.endsWith('animal') && /\b(animal|snake|cat|reptile|second|2)\b/i.test(lower)) score += 4;
        if (sense.id.endsWith('island') && /\b(island|place|indonesia|second|2)\b/i.test(lower)) score += 4;
        if (sense.id.endsWith('finance') && /\b(index|stock|market|finance|nse|first|1)\b/i.test(lower)) score += 4;
        if (sense.id.endsWith('word') && /\b(word|english|meaning|second|2)\b/i.test(lower)) score += 4;
        if (sense.id.endsWith('planet') && /\b(planet|space|first|1)\b/i.test(lower)) score += 4;
        if (sense.id.endsWith('element') && /\b(element|chemical|metal|second|2)\b/i.test(lower)) score += 4;
        if (sense.id.endsWith('car') && /\b(car|auto|brand|first|1)\b/i.test(lower)) score += 4;
      }

      if (score > bestScore) {
        bestScore = score;
        bestSense = sense;
      }
    }

    if (bestSense && bestScore > 0) {
      return {
        term: entry.term,
        resolvedMeaning: bestSense.label,
        resolvedSearchHint: bestSense.searchHint,
        domainOverride: bestSense.domain,
        excludeKeywords: bestSense.excludeKeywords,
        needsClarification: false,
        clarificationQuestion: null,
        options: entry.senses.map((s) => s.label),
      };
    }

    // Bare or genuinely ambiguous prompt with zero context cues -> ask one short clarification question
    const isShortBarePrompt =
      trimmed.split(/\s+/).length <= 7 &&
      /^(?:tell me about|what is|what's|explain|define|describe|info on|about|compare)?\s*(?:an?|the)?\s*(?:apple|python|java|nifty|mercury|jaguar)\s*[?!.]*$/i.test(
        trimmed
      );

    if (isShortBarePrompt) {
      return {
        term: entry.term,
        resolvedMeaning: null,
        resolvedSearchHint: null,
        excludeKeywords: [],
        needsClarification: true,
        clarificationQuestion: entry.clarificationQuestion,
        options: entry.senses.map((s) => s.label),
      };
    }
  }

  return {
    term: null,
    resolvedMeaning: null,
    resolvedSearchHint: null,
    excludeKeywords: [],
    needsClarification: false,
    clarificationQuestion: null,
    options: [],
  };
}

const DOMAIN_RULES: Array<{ domain: UniversalDomain; patterns: RegExp[] }> = [
  {
    domain: 'Deep Learning',
    patterns: [/\b(deep learning|transformer|backpropagation|neural network|cnn|rnn|lstm|attention mechanism|diffusion|gan|autoencoder|pytorch|tensorflow|lora|qlora)\b/i],
  },
  {
    domain: 'Machine Learning',
    patterns: [/\b(machine learning|random forest|xgboost|gradient boosting|supervised|unsupervised|regression|classification|clustering|overfitting|cross-validation|scikit|svm|decision tree)\b/i],
  },
  {
    domain: 'Artificial Intelligence',
    patterns: [/\b(artificial intelligence|\bai\b|\bllm\b|rag|agentic|prompt engineering|openai|deepseek|qwen|llama|mistral|gemma|multimodal|tokenization|vllm|ollama)\b/i],
  },
  {
    domain: 'Data Science',
    patterns: [/\b(data science|dataset|dataframe|pandas|visualization|etl|a\/b test|correlation|analytics|csv|sql query|kpi|cohort)\b/i],
  },
  {
    domain: 'Programming',
    patterns: [/\b(code|coding|programming|debug|debugging|algorithm|data structure|typescript|javascript|react|node\.?js|fastapi|django|docker|kubernetes|git|compiler|function|class|regex|html|css|sql|rust|golang|c\+\+)\b/i],
  },
  {
    domain: 'Mathematics',
    patterns: [/\b(math|mathematics|algebra|calculus|derivative|integral|probability|statistics|matrix|matrices|eigenvalue|quadratic|theorem|proof|geometry|trigonometry|factorial|equation|solve\s+[\dx])\b/i],
  },
  {
    domain: 'Finance',
    patterns: [/\b(finance|financial|stock|stocks|nifty|sensex|nasdaq|s&p 500|equity|mutual fund|etf|bond|portfolio|dividend|valuation|ipo|pe ratio|crypto|bitcoin|banking|interest rate|mortgage|tax|budget)\b/i],
  },
  {
    domain: 'Economics',
    patterns: [/\b(economics|economy|gdp|inflation|deflation|recession|monetary policy|fiscal policy|central bank|rbi|federal reserve|supply and demand|macroeconomics|microeconomics|tariff|trade deficit)\b/i],
  },
  {
    domain: 'Business',
    patterns: [/\b(business|startup|strategy|marketing|saas|b2b|b2c|revenue|profit margin|go-to-market|pricing|management|leadership|supply chain|crm|pitch deck|operations)\b/i],
  },
  {
    domain: 'Healthcare',
    patterns: [/\b(health|healthcare|medical|medicine|symptom|disease|diabetes|blood pressure|nutrition|calories|vitamin|diet|vaccine|anatomy|mental health|sleep|exercise|doctor|clinical|therapy|protein|fruit)\b/i],
  },
  {
    domain: 'Science',
    patterns: [/\b(physics|chemistry|biology|photosynthesis|quantum|relativity|gravity|dna|rna|cell|evolution|molecule|atom|thermodynamics|climate|ecosystem|astronomy|planet|species|snake|reptile|wildlife)\b/i],
  },
  {
    domain: 'Engineering',
    patterns: [/\b(engineering|mechanical|civil|electrical|circuit|semiconductor|aerospace|robotics|structural|bridge|turbine|thermodynamic|cad|signal processing|embedded)\b/i],
  },
  {
    domain: 'History',
    patterns: [/\b(history|historical|empire|dynasty|world war|revolution|ancient|medieval|colonial|independence|treaty|civilization|century|mughal|maurya|roman|renaissance)\b/i],
  },
  {
    domain: 'Geography',
    patterns: [/\b(geography|continent|capital city|river|mountain|ocean|island|country|countries|border|latitude|longitude|climate zone|peninsula|population of|located)\b/i],
  },
  {
    domain: 'Politics',
    patterns: [/\b(politics|political|parliament|constitution|election|democracy|president|prime minister|senate|policy|diplomacy|geopolitics|government|bill|legislation)\b/i],
  },
  {
    domain: 'Sports',
    patterns: [/\b(sport|sports|cricket|ipl|football|soccer|fifa|nba|basketball|tennis|olympics|badminton|formula 1|f1|tournament|world cup|match|score|player|stadium)\b/i],
  },
  {
    domain: 'Entertainment',
    patterns: [/\b(movie|movies|film|cinema|bollywood|hollywood|music|album|song|series|anime|book|novel|actor|director|oscars|gaming|video game|concert)\b/i],
  },
  {
    domain: 'Travel',
    patterns: [/\b(travel|itinerary|trip|vacation|flight|hotel|visa|tourist|destination|sightseeing|backpacking|beach|resort|things to do in)\b/i],
  },
  {
    domain: 'Current Affairs',
    patterns: [/\b(current affairs|breaking news|today's news|latest news|headlines|recent developments|this week|right now)\b/i],
  },
  {
    domain: 'News',
    patterns: [/\b(news|headline|press release|journalism|report today|happening today)\b/i],
  },
  {
    domain: 'Research',
    patterns: [/\b(research paper|arxiv|literature review|peer-reviewed|meta-analysis|hypothesis|methodology|citation|study finds|empirical)\b/i],
  },
  {
    domain: 'Education',
    patterns: [/\b(study plan|exam|syllabus|curriculum|homework|lesson|university|college|scholarship|grammar|vocabulary|definition|tutorial|learn)\b/i],
  },
  {
    domain: 'Personal Productivity',
    patterns: [/\b(email|leave request|cover letter|resume|schedule|habit|time management|todo|to-do|meeting notes|follow.?up|productivity|pomodoro|daily routine)\b/i],
  },
  {
    domain: 'Technology',
    patterns: [/\b(technology|smartphone|iphone|android|cloud computing|cybersecurity|5g|hardware|gpu|cpu|processor|internet|blockchain|iot|vr|ar)\b/i],
  },
];

export function classifyUniversalDomain(
  prompt: string,
  disambiguation: DisambiguationResult
): UniversalDomain {
  if (disambiguation.domainOverride) {
    return disambiguation.domainOverride;
  }
  for (const rule of DOMAIN_RULES) {
    if (rule.patterns.some((p) => p.test(prompt))) {
      return rule.domain;
    }
  }
  return 'General Knowledge';
}

const REALTIME_TRIGGER_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'today', pattern: /\btoday(?:'s)?\b/i },
  { label: 'latest', pattern: /\blatest\b/i },
  { label: 'current', pattern: /\bcurrent(?:ly)?\b/i },
  { label: 'now', pattern: /\b(?:right\s+)?now\b/i },
  { label: 'recently', pattern: /\brecent(?:ly)?\b/i },
  { label: 'this week', pattern: /\bthis\s+(?:week|month|morning|evening)\b|\btonight\b/i },
  { label: 'live', pattern: /\blive\b|\breal-?time\b/i },
  { label: 'breaking news', pattern: /\bbreaking\s+news\b|\bheadlines?\b/i },
  { label: 'updated information', pattern: /\bupdated\s+info(?:rmation)?\b|\bas\s+of\s+today\b|\bmost\s+recent\b/i },
  {
    label: 'live market/weather/score',
    pattern: /\b(stock\s+price|share\s+price|gold\s+price|exchange\s+rate|weather\s+in|current\s+temperature|live\s+score|match\s+score)\b/i,
  },
];

export function detectRealTimeContext(prompt: string, now: Date = new Date()): RealTimeContextInfo {
  const matchedTriggers: string[] = [];
  for (const rule of REALTIME_TRIGGER_PATTERNS) {
    if (rule.pattern.test(prompt)) {
      matchedTriggers.push(rule.label);
    }
  }
  const currentDateIso = now.toISOString().slice(0, 10);
  const currentDateReadable = now.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const currentTimeUtc = `${now.toISOString().slice(11, 16)} UTC`;

  return {
    requiresRealTime: matchedTriggers.length > 0,
    matchedTriggers,
    currentDateIso,
    currentDateReadable,
    currentTimeUtc,
  };
}

export function detectRequiresCurrentInfo(prompt: string): boolean {
  return detectRealTimeContext(prompt).requiresRealTime;
}

export function evaluateSourceFreshness(
  dateStr: string | undefined,
  now: Date = new Date()
): 'current' | 'recent' | 'historical' | 'undated' {
  if (!dateStr) return 'undated';
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) {
    const yearMatch = dateStr.match(/\b(19\d{2}|20\d{2})\b/);
    if (!yearMatch) return 'undated';
    const year = Number(yearMatch[1]);
    const currentYear = now.getUTCFullYear();
    if (year >= currentYear) return 'recent';
    return 'historical';
  }
  const ageDays = (now.getTime() - parsed) / (1000 * 60 * 60 * 24);
  if (ageDays <= 14) return 'current';
  if (ageDays <= 120) return 'recent';
  return 'historical';
}

export function detectVisualIntent(prompt: string): VisualIntentKind {
  const lower = prompt.toLowerCase();
  if (
    /\b(generate|create|draw|design|paint|render|make)\s+(?:me\s+)?(?:an?\s+)?(?:original\s+|ai\s+)?(?:image|picture|photo|photograph|illustration|artwork|logo|poster|wallpaper|portrait)\b/i.test(
      lower
    )
  ) {
    return 'generate_image';
  }
  if (
    /\b(bar\s*chart|line\s*chart|pie\s*chart|chart|graph|plot|visualize|visualise|histogram|trend\s*line)\b/i.test(
      lower
    )
  ) {
    return 'data_chart';
  }
  if (/\b(diagram|flowchart|architecture\s+diagram|mind\s*map)\b/i.test(lower)) {
    return 'diagram';
  }
  if (
    /\b(show\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|photograph|pic)|picture\s+of|photo\s+of|image\s+of|what\s+does\s+.+\s+look\s+like)\b/i.test(
      lower
    )
  ) {
    return 'retrieve_image';
  }
  return 'none';
}

export function detectComplexReasoningMode(
  prompt: string,
  intent: QuestionIntent,
  domain: UniversalDomain
): ComplexReasoningMode {
  const lower = prompt.toLowerCase();
  if (
    intent === 'math' ||
    (domain === 'Mathematics' && /\b(solve|calculate|compute|prove|derivative|integral|mean|median|standard deviation|compound interest|probability)\b/i.test(lower))
  ) {
    return 'math_step_by_step';
  }
  if (
    /\b(error|bug|exception|crash|failing|failed|doesn't work|not working|debug|troubleshoot|root cause|why is my|fix this|memory leak|cors|timeout|500|429|deadlock|n\+1|hydration)\b/i.test(
      lower
    )
  ) {
    return 'technical_root_cause';
  }
  if (intent === 'coding') {
    return 'code_solution';
  }
  if (
    intent === 'comparison' ||
    intent === 'analysis' ||
    /\b(trade-?offs|pros and cons|architecture|strategy|optimize|multiple constraints|decision|compare|evaluate|which should i choose)\b/i.test(
      lower
    )
  ) {
    return 'multi_criteria_analysis';
  }
  return 'standard';
}

export interface AttachmentKindHint {
  kind?: string;
  mimeType?: string;
  name?: string;
}

export function selectIntelligentTools(params: {
  prompt: string;
  intent: QuestionIntent;
  domain: UniversalDomain;
  requiresCurrentInfo: boolean;
  requiresExternalSearch: boolean;
  visualIntent: VisualIntentKind;
  needsClarification: boolean;
  attachments?: AttachmentKindHint[];
}): SelectedToolPlan[] {
  if (params.needsClarification || params.intent === 'greeting') {
    return [];
  }

  const tools: SelectedToolPlan[] = [];
  const lower = params.prompt.toLowerCase();
  const atts = params.attachments ?? [];

  if (atts.some((a) => a.kind === 'image' || /^image\//i.test(a.mimeType || ''))) {
    tools.push({ tool: 'image_understanding', reason: 'Inspect uploaded image or visual diagram' });
  }
  if (atts.some((a) => a.kind === 'audio' || /^audio\//i.test(a.mimeType || ''))) {
    tools.push({ tool: 'audio_processing', reason: 'Process uploaded audio or speech recording' });
  }
  if (params.visualIntent === 'generate_image') {
    tools.push({ tool: 'image_generation', reason: 'Create requested original image if local ComfyUI/SDXL is online' });
  }
  if (/\b(read aloud|speak this|text to speech|text-to-speech|tts|voice output|audio version)\b/i.test(lower)) {
    tools.push({ tool: 'text_to_speech', reason: 'Convert generated response to spoken audio' });
  }
  if (
    params.intent === 'math' ||
    /\b(calculate|compute|mean|median|average|std dev|standard deviation|variance|percentage|compound interest|statistics|data analysis)\b/i.test(
      lower
    ) ||
    atts.some((a) => /\.csv$|\.json$/i.test(a.name || ''))
  ) {
    tools.push({ tool: 'python_math', reason: 'Run deterministic calculation or statistical analysis' });
  }
  if (params.intent === 'coding') {
    tools.push({ tool: 'code_execution', reason: 'Verify generated code in isolated sandbox' });
  }
  if (
    (params.requiresExternalSearch ||
      params.requiresCurrentInfo ||
      params.visualIntent === 'retrieve_image') &&
    params.visualIntent !== 'generate_image' &&
    params.visualIntent !== 'data_chart'
  ) {
    tools.push({
      tool: 'web_search',
      reason: params.requiresCurrentInfo
        ? 'Retrieve recent dated sources and verify freshness'
        : 'Retrieve verified domain-appropriate reference sources',
    });
  }

  return tools;
}

const ACADEMIC_DOMAINS = new Set<UniversalDomain>([
  'Artificial Intelligence',
  'Machine Learning',
  'Deep Learning',
  'Data Science',
  'Mathematics',
  'Science',
  'Engineering',
  'Research',
]);

export function analyzeUserQuestion(
  prompt: string,
  history: ConversationMessageContext[] = [],
  attachments: AttachmentKindHint[] = [],
  now: Date = new Date()
): QuestionAnalysis {
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();
  const disambiguation = disambiguatePrompt(trimmed, history);
  const domain = classifyUniversalDomain(trimmed, disambiguation);
  const keywords = extractKeywords(trimmed);
  const entities = extractEntities(trimmed);
  const realTimeContext = detectRealTimeContext(trimmed, now);
  const requiresCurrentInfo = realTimeContext.requiresRealTime;
  const visualIntent = detectVisualIntent(trimmed);

  // Determine primary user intent
  let intent: QuestionIntent = 'factual';
  let expectedFormat: ExpectedAnswerFormat = 'direct_prose';

  if (disambiguation.needsClarification) {
    intent = 'clarification';
    expectedFormat = 'clarification_question';
  } else if (
    /^(hi|hello|hey|namaste|good\s*(morning|afternoon|evening)|how are you|who are you|what can you do)\b/i.test(
      lower
    ) &&
    trimmed.length < 90
  ) {
    intent = 'greeting';
  } else if (
    history.length > 0 &&
    trimmed.length < 65 &&
    /^(make it shorter|shorter|summarize|tl;?dr|bullet|bullets|thanks|thank you|ok|okay|got it|tell me more|elaborate|continue|what did i ask|recap)/i.test(
      lower
    )
  ) {
    intent = 'followup';
  } else if (
    /\b(write|draft|compose)\b/i.test(lower) &&
    /\b(email|e-mail|letter|leave|cover letter|resume|essay|speech|apology|follow.?up|plan|schedule)\b/i.test(lower)
  ) {
    intent = 'writing';
    expectedFormat = 'draft_document';
  } else if (
    domain === 'Programming' &&
    disambiguation.resolvedMeaning !== 'Python (Snake / Reptile)' &&
    disambiguation.resolvedMeaning !== 'Java (Island in Indonesia)' &&
    /\b(write|implement|create|build|code|debug|fix|refactor|function|script|query|algorithm|fibonacci|sort|search|api)\b/i.test(
      lower
    )
  ) {
    intent = 'coding';
    expectedFormat = 'code_with_explanation';
  } else if (
    domain === 'Mathematics' &&
    /\b(solve|calculate|compute|derivative|integral|factor|simplify|evaluate|mean|median|standard deviation|compound interest)\b|\d+\s*[+\-*/^]\s*\d+/i.test(
      lower
    )
  ) {
    intent = 'math';
    expectedFormat = 'step_by_step_solution';
  } else if (/\b(vs\.?|versus|compare|difference between|differences between)\b/i.test(lower)) {
    intent = 'comparison';
    expectedFormat = 'side_by_side_comparison';
  } else if (requiresCurrentInfo) {
    intent = 'realtime_lookup';
  } else if (/^(how to|how do i|steps to|guide to)\b/i.test(lower)) {
    intent = 'how_to';
    expectedFormat = 'bullet_summary';
  } else if (/^(explain|why does|why is|how does|how do|describe|what is|what are)\b/i.test(lower)) {
    intent = 'explanation';
  } else if (/\b(analyze|evaluate|pros and cons|trade-?offs|impact of)\b/i.test(lower)) {
    intent = 'analysis';
    expectedFormat = 'bullet_summary';
  }

  const requiresExternalSearch =
    !disambiguation.needsClarification &&
    intent !== 'greeting' &&
    intent !== 'writing' &&
    intent !== 'followup' &&
    intent !== 'math' &&
    visualIntent !== 'generate_image' &&
    visualIntent !== 'data_chart' &&
    (requiresCurrentInfo ||
      visualIntent === 'retrieve_image' ||
      intent === 'factual' ||
      intent === 'explanation' ||
      intent === 'comparison' ||
      intent === 'analysis' ||
      domain === 'News' ||
      domain === 'Current Affairs' ||
      domain === 'Research');

  const reasoningMode = detectComplexReasoningMode(trimmed, intent, domain);
  const selectedTools = selectIntelligentTools({
    prompt: trimmed,
    intent,
    domain,
    requiresCurrentInfo,
    requiresExternalSearch,
    visualIntent,
    needsClarification: disambiguation.needsClarification,
    attachments,
  });

  // Construct clean, disambiguated search query
  let baseClean = trimmed
    .replace(
      /^(what is the|what is|what are|who is|who was|where is|when was|why is|how does|how do|how big is|how long do|how long does|can you explain|please explain|explain|define|meaning of|tell me about|describe|summarize|give me an overview of|show me a picture of|show me an image of|show me a photo of|show me pictures of|show me images of|picture of|photo of|image of|what does)\s+/i,
      ''
    )
    .replace(/\s+look like[?!.]*$/i, '')
    .replace(/[?!.]+$/g, '')
    .trim();

  if (disambiguation.resolvedSearchHint) {
    // If prompt was just a short clarification answer (e.g. "the fruit"), use the resolved search hint directly
    if (trimmed.split(/\s+/).length <= 4) {
      baseClean = disambiguation.resolvedSearchHint;
    } else {
      const hintWords = disambiguation.resolvedSearchHint
        .split(/\s+/)
        .filter((w) => !baseClean.toLowerCase().includes(w.toLowerCase()))
        .slice(0, 3);
      baseClean = `${baseClean} ${hintWords.join(' ')}`.trim();
    }
  }

  const preferredSources: Array<'searxng' | 'wikipedia' | 'arxiv'> = ['searxng', 'wikipedia'];
  if (
    ACADEMIC_DOMAINS.has(domain) &&
    /\b(paper|arxiv|study|research|theorem|algorithm|neural|llm|lora|qlora|transformer|quantum|physics|biology|chemistry|architecture|benchmark|method)\b/i.test(
      lower
    )
  ) {
    preferredSources.push('arxiv');
  }

  const reasoningChecks: string[] = [
    `Domain: ${domain} · Intent: ${intent.replace(/_/g, ' ')} · Mode: ${reasoningMode.replace(/_/g, ' ')}`,
  ];
  if (selectedTools.length > 0) {
    reasoningChecks.push(
      `Tools selected: ${selectedTools.map((t) => t.tool.replace(/_/g, ' ')).join(', ')}`
    );
  }
  if (disambiguation.resolvedMeaning) {
    reasoningChecks.push(`Disambiguated "${disambiguation.term}" -> ${disambiguation.resolvedMeaning}`);
  } else if (disambiguation.needsClarification) {
    reasoningChecks.push(`Ambiguous term "${disambiguation.term}" detected -> requested 1 concise clarification`);
  }
  if (requiresCurrentInfo) {
    reasoningChecks.push(
      `Time-sensitive query (${realTimeContext.matchedTriggers.slice(0, 3).join(', ')}) checked against ${realTimeContext.currentDateReadable} (${realTimeContext.currentTimeUtc})`
    );
  }
  if (visualIntent !== 'none') {
    reasoningChecks.push(`Visual intelligence mode: ${visualIntent.replace(/_/g, ' ')}`);
  }

  return {
    originalPrompt: trimmed,
    intent,
    domain,
    keywords,
    entities,
    requiresCurrentInfo,
    realTimeContext,
    requiresExternalSearch,
    expectedFormat,
    disambiguation,
    visualIntent,
    reasoningMode,
    selectedTools,
    recommendedSearchQuery: baseClean.slice(0, 180) || trimmed.slice(0, 180),
    preferredSources,
    reasoningChecks,
  };
}

function canonicalizeUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    u.hash = '';
    const cleanedPath = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.protocol}//${u.hostname.toLowerCase()}${cleanedPath}${u.search}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

function assessSourceCredibility(url: string, provider?: string): 'high' | 'medium' | 'low' {
  const lower = `${url} ${provider || ''}`.toLowerCase();
  if (
    /\b(wikipedia\.org|arxiv\.org|\.gov\b|\.edu\b|nature\.com|science\.org|ieee\.org|acm\.org|nih\.gov|who\.int|reuters\.com|bbc\.com|apnews\.com|nseindia\.com|rbi\.org\.in|mdn\.mozilla|python\.org|pytorch\.org)\b/.test(
      lower
    )
  ) {
    return 'high';
  }
  if (/\b(reddit\.com|quora\.com|pinterest\.com|tiktok\.com|blogspot\.|wordpress\.)\b/.test(lower)) {
    return 'low';
  }
  return 'medium';
}

function extractPublishedDate(text: string): string | undefined {
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const monthYear = text.match(
    /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+20\d{2}|20\d{2})\b/i
  );
  return monthYear?.[1];
}

/**
 * Intelligent Search Verification Filter:
 * - Removes duplicate URLs and duplicate titles
 * - Removes off-topic or wrong-sense disambiguation results
 * - Rejects unrelated arXiv papers on non-academic topics
 * - Ranks remaining sources by semantic relevance + credibility
 */
export function filterAndRankSearchSources(
  rawSources: GroundingSource[],
  analysis: QuestionAnalysis,
  maxResults = 5
): SearchVerificationReport {
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  let duplicateCount = 0;
  let removedCount = 0;

  const queryKeywords = Array.from(
    new Set([
      ...analysis.keywords,
      ...extractKeywords(analysis.recommendedSearchQuery),
    ])
  ).filter((w) => w.length >= 2);

  const allowArxiv = analysis.preferredSources.includes('arxiv');
  const verified: VerifiedSearchSource[] = [];

  for (const src of rawSources) {
    if (!src.uri || !src.title) {
      removedCount += 1;
      continue;
    }

    const canonUrl = canonicalizeUrl(src.uri);
    const normTitle = src.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (seenUrls.has(canonUrl) || (normTitle.length > 6 && seenTitles.has(normTitle))) {
      duplicateCount += 1;
      continue;
    }

    const combined = `${src.title} ${src.snippet || ''}`.toLowerCase();

    // Filter out arXiv preprints when user's domain is non-academic
    const isArxiv = /arxiv\.org/i.test(src.uri) || /arxiv/i.test(src.provider || '');
    if (isArxiv && !allowArxiv) {
      removedCount += 1;
      continue;
    }

    // Filter out Wikipedia disambiguation pages
    if (/\(disambiguation\)/i.test(src.title) || /may refer to:/i.test(src.snippet || '')) {
      removedCount += 1;
      continue;
    }

    // Filter out wrong-sense homonym results
    const excludedHit = analysis.disambiguation.excludeKeywords.some((badKw) =>
      combined.includes(badKw.toLowerCase())
    );
    if (excludedHit) {
      removedCount += 1;
      continue;
    }

    // Compute relevance against actual query keywords
    let matchedCount = 0;
    for (const kw of queryKeywords) {
      if (combined.includes(kw)) matchedCount += 1;
    }
    const keywordRatio = queryKeywords.length > 0 ? matchedCount / queryKeywords.length : 0.5;

    // Bonus if title matches core entity or disambiguated meaning
    const titleLower = src.title.toLowerCase();
    let titleBonus = 0;
    if (
      analysis.disambiguation.term &&
      titleLower.includes(analysis.disambiguation.term.toLowerCase())
    ) {
      titleBonus += 0.2;
    }
    for (const ent of analysis.entities) {
      if (titleLower.includes(ent.toLowerCase())) {
        titleBonus += 0.15;
        break;
      }
    }

    const credibility = assessSourceCredibility(src.uri, src.provider);
    const credBonus = credibility === 'high' ? 0.15 : credibility === 'medium' ? 0.05 : -0.1;
    const relevanceScore = Math.max(0, Math.min(1, Number((keywordRatio * 0.75 + titleBonus + credBonus).toFixed(3))));

    // Reject clearly unrelated results
    if (queryKeywords.length > 0 && matchedCount === 0 && titleBonus === 0) {
      removedCount += 1;
      continue;
    }
    if (relevanceScore < 0.22) {
      removedCount += 1;
      continue;
    }

    seenUrls.add(canonUrl);
    if (normTitle.length > 6) seenTitles.add(normTitle);

    const detectedDate =
      src.publishedDate || src.lastUpdated || extractPublishedDate(`${src.title} ${src.snippet || ''}`);
    const freshness = evaluateSourceFreshness(detectedDate);

    verified.push({
      ...src,
      relevanceScore,
      credibility,
      publishedDate: src.publishedDate ?? detectedDate,
      lastUpdated: src.lastUpdated ?? detectedDate,
      freshness,
    });
  }

  verified.sort((a, b) => b.relevanceScore - a.relevanceScore);
  const finalSources = verified.slice(0, maxResults);

  // Detect numerical/factual disagreement across snippets when multiple sources cite conflicting figures
  let hasDisagreement = false;
  let disagreementNote: string | null = null;
  if (finalSources.length >= 2) {
    const yearSets = finalSources.map((s) =>
      Array.from(new Set((s.snippet || '').match(/\b(19\d{2}|20\d{2})\b/g) ?? []))
    );
    if (
      yearSets[0].length > 0 &&
      yearSets[1].length > 0 &&
      !yearSets[0].some((y) => yearSets[1].includes(y)) &&
      /\b(when|year|founded|invented|born|date)\b/i.test(analysis.originalPrompt)
    ) {
      hasDisagreement = true;
      disagreementNote = `Retrieved sources reference different dates (${yearSets[0][0]} vs. ${yearSets[1][0]}); verify the exact event context in the linked sources below.`;
    }
  }

  return {
    queryUsed: analysis.recommendedSearchQuery,
    verifiedSources: finalSources,
    removedCount,
    duplicateCount,
    hasDisagreement,
    disagreementNote,
  };
}

export interface RealTimeHonestyAssessment {
  requiresLiveFeed: boolean;
  hasLiveData: boolean;
  checkedTimestampLabel: string;
  latestSourceDate: string | null;
  freshnessStatus: 'verified_live' | 'stale_or_reference_only' | 'unavailable' | 'not_required';
  honestNotice: string | null;
}

/**
 * Section 6 Real-Time Verification Guard:
 * - Always records the exact checked date/time
 * - Inspects publication / last-updated dates on retrieved sources
 * - Prevents fabricating live stock/gold prices, weather, breaking news, or live scores
 *   when no real-time live feed was actually queried
 */
export function evaluateRealTimeAccuracyGuard(
  analysis: QuestionAnalysis,
  verifiedSources: VerifiedSearchSource[]
): RealTimeHonestyAssessment {
  const checkedTimestampLabel = `${analysis.realTimeContext.currentDateReadable} (${analysis.realTimeContext.currentTimeUtc})`;

  if (!analysis.requiresCurrentInfo) {
    return {
      requiresLiveFeed: false,
      hasLiveData: false,
      checkedTimestampLabel,
      latestSourceDate: null,
      freshnessStatus: 'not_required',
      honestNotice: null,
    };
  }

  const datedSources = verifiedSources
    .map((s) => s.lastUpdated || s.publishedDate)
    .filter((d): d is string => Boolean(d))
    .sort()
    .reverse();
  const latestSourceDate = datedSources[0] ?? null;

  const hasLiveWebProvider = verifiedSources.some((s) =>
    /searxng/i.test(s.provider || '')
  );
  const hasFreshSource = verifiedSources.some((s) => s.freshness === 'current');

  if (hasLiveWebProvider && hasFreshSource) {
    return {
      requiresLiveFeed: true,
      hasLiveData: true,
      checkedTimestampLabel,
      latestSourceDate,
      freshnessStatus: 'verified_live',
      honestNotice: null,
    };
  }

  if (hasLiveWebProvider) {
    return {
      requiresLiveFeed: true,
      hasLiveData: true,
      checkedTimestampLabel,
      latestSourceDate,
      freshnessStatus: 'stale_or_reference_only',
      honestNotice: `**Checked on ${checkedTimestampLabel}:** Live search returned sources${
        latestSourceDate ? ` (latest dated **${latestSourceDate}**)` : ''
      }, though recency could not be verified for every detail.`,
    };
  }

  return {
    requiresLiveFeed: true,
    hasLiveData: false,
    checkedTimestampLabel,
    latestSourceDate,
    freshnessStatus: 'unavailable',
    honestNotice: `**Checked on ${checkedTimestampLabel}:** I do not have a live real-time news, market, or weather search feed connected right now, so I cannot retrieve today's live updates or numbers—and I will not fabricate them.${
      latestSourceDate
        ? ` The reference summary below was last updated **${latestSourceDate}** and may not reflect events happening right now.`
        : ''
    } To enable live web search, connect a self-hosted **SearXNG** instance in **Settings -> Local AI Engines**.`,
  };
}
