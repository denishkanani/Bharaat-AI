import type { GroundingSource } from '../types/bharat.ts';
import {
  analyzeUserQuestion,
  filterAndRankSearchSources,
  type QuestionAnalysis,
  type SearchVerificationReport,
} from '../utils/universalUnderstanding.ts';

function sanitizeBaseUrl(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.hostname === '169.254.169.254' || parsed.hostname === 'metadata.google.internal') {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'BharatAI-LocalResearch/1.0',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 6000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'BharatAI-LocalResearch/1.0',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Intelligent Open Search Engine:
 * - Understands & disambiguates the user's question before querying
 * - Selects appropriate sources by domain (never dumps arXiv preprints onto non-academic topics)
 * - Removes duplicates, disambiguation stubs, wrong-sense homonyms, and unrelated results
 * - Operates 100% without paid third-party search APIs
 */
export async function researchOpenWebVerified(
  query: string,
  maxResults = 6,
  analysisOverride?: QuestionAnalysis
): Promise<SearchVerificationReport> {
  const analysis = analysisOverride ?? analyzeUserQuestion(query);
  const searchQuery = analysis.recommendedSearchQuery.trim().slice(0, 220);
  if (!searchQuery) {
    return {
      queryUsed: '',
      verifiedSources: [],
      removedCount: 0,
      duplicateCount: 0,
      hasDisagreement: false,
      disagreementNote: null,
    };
  }

  const rawCandidates: GroundingSource[] = [];

  const pushCandidate = (src: GroundingSource) => {
    if (!src.uri || !src.title) return;
    try {
      const u = new URL(src.uri);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    } catch {
      return;
    }
    rawCandidates.push(src);
  };

  // 1. Prefer user's self-hosted SearXNG instance if configured
  const searxBase = sanitizeBaseUrl(process.env.SEARXNG_BASE_URL);
  if (searxBase) {
    try {
      const timeRangeParam = analysis.requiresCurrentInfo ? '&time_range=month' : '';
      const data = await fetchJsonWithTimeout<{
        results?: Array<{ title?: string; url?: string; content?: string; publishedDate?: string }>;
      }>(`${searxBase}/search?format=json&q=${encodeURIComponent(searchQuery)}${timeRangeParam}`, 5000);

      for (const item of (data.results ?? []).slice(0, maxResults * 2)) {
        if (item.url && item.title) {
          const pubIso = item.publishedDate ? item.publishedDate.slice(0, 10) : undefined;
          const datePrefix = pubIso ? `(${pubIso}) ` : '';
          pushCandidate({
            title: item.title.trim(),
            uri: item.url.trim(),
            snippet: `${datePrefix}${item.content?.replace(/\s+/g, ' ').trim() || ''}`.slice(0, 260),
            provider: 'SearXNG (Self-Hosted)',
            publishedDate: pubIso,
            lastUpdated: pubIso,
          });
        }
      }
    } catch {
      // Fall through to open Wikipedia / arXiv retrieval
    }
  }

  // 2. Domain-selected open knowledge retrieval (Wikipedia always; arXiv ONLY when topic is academic/scientific)
  const shouldQueryArxiv = analysis.preferredSources.includes('arxiv');
  const wikiPromise = fetchJsonWithTimeout<{
    query?: {
      search?: Array<{ title: string; snippet?: string; pageid: number; timestamp?: string }>;
    };
  }>(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      searchQuery
    )}&srlimit=5&format=json&utf8=1`,
    5000
  );

  const arxivPromise = shouldQueryArxiv
    ? fetchTextWithTimeout(
        `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(
          searchQuery
        )}&start=0&max_results=3`,
        5500
      )
    : Promise.resolve('');

  const [wikiResult, arxivResult] = await Promise.allSettled([wikiPromise, arxivPromise]);

  if (wikiResult.status === 'fulfilled') {
    const items = wikiResult.value.query?.search ?? [];
    for (const item of items) {
      const cleanSnippet = (item.snippet ?? '')
        .replace(/<[^>]+>/g, '')
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim();
      const updatedIso = item.timestamp ? item.timestamp.slice(0, 10) : undefined;
      pushCandidate({
        title: `${item.title} — Wikipedia`,
        uri: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`,
        snippet: cleanSnippet.slice(0, 260),
        provider: 'Wikipedia Open API',
        lastUpdated: updatedIso,
      });
    }
  }

  if (shouldQueryArxiv && arxivResult.status === 'fulfilled' && arxivResult.value) {
    const xml = arxivResult.value;
    const entryMatches = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
    for (const entry of entryMatches.slice(0, 3)) {
      const idMatch = entry.match(/<id>([^<]+)<\/id>/);
      const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
      const summaryMatch = entry.match(/<summary>([\s\S]*?)<\/summary>/);
      const pubMatch = entry.match(/<published>([^<]+)<\/published>/);
      const uri = idMatch?.[1]?.trim();
      const title = titleMatch?.[1]?.replace(/\s+/g, ' ').trim();
      const pubDate = pubMatch?.[1]?.slice(0, 10);
      const snippet = `${pubDate ? `(${pubDate}) ` : ''}${summaryMatch?.[1]?.replace(/\s+/g, ' ').trim() || ''}`.slice(
        0,
        260
      );
      if (uri && title) {
        pushCandidate({
          title: `${title} — arXiv`,
          uri,
          snippet,
          provider: 'arXiv Open Science',
          publishedDate: pubDate,
          lastUpdated: pubDate,
        });
      }
    }
  }

  return filterAndRankSearchSources(rawCandidates, analysis, maxResults);
}

/**
 * Retrieves a verified, relevant real-world reference photograph from Wikipedia / Wikimedia Commons
 * along with its factual explanation and canonical source URL. Never returns unrelated images.
 */
export async function fetchVerifiedOpenImage(
  query: string,
  excludeKeywords: string[] = []
): Promise<{
  title: string;
  imageUrl: string;
  sourceUrl: string;
  explanation: string;
  lastUpdated?: string;
} | null> {
  const cleaned = query
    .replace(
      /^(show me|give me|find|fetch|display)?\s*(a|an|the)?\s*(picture|photo|photograph|image|pic)s?\s*(of)?\s*/i,
      ''
    )
    .replace(/[?!.]+$/g, '')
    .trim()
    .slice(0, 120);
  if (!cleaned || cleaned.length < 2) return null;

  try {
    const searchData = await fetchJsonWithTimeout<{
      query?: { search?: Array<{ title?: string; snippet?: string; timestamp?: string }> };
    }>(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        cleaned
      )}&srlimit=5&format=json&utf8=1`,
      4500
    );
    const candidates = (searchData.query?.search ?? []).filter((item) => {
      if (!item.title) return false;
      if (/\(disambiguation\)/i.test(item.title)) return false;
      const text = `${item.title} ${item.snippet || ''}`.toLowerCase();
      if (/may refer to:/i.test(text)) return false;
      if (excludeKeywords.some((bad) => text.includes(bad.toLowerCase()))) return false;
      return true;
    });

    for (const candidate of candidates.slice(0, 3)) {
      if (!candidate.title) continue;
      const summary = await fetchJsonWithTimeout<{
        type?: string;
        title?: string;
        description?: string;
        extract?: string;
        thumbnail?: { source?: string };
        originalimage?: { source?: string };
        content_urls?: { desktop?: { page?: string } };
      }>(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          candidate.title.replace(/ /g, '_')
        )}`,
        4500
      );

      if (summary.type === 'disambiguation') continue;
      const imgUrl = summary.thumbnail?.source || summary.originalimage?.source;
      if (!imgUrl || !/^https:\/\/upload\.wikimedia\.org\//i.test(imgUrl)) continue;
      const lowerText = `${summary.title || ''} ${summary.extract || ''}`.toLowerCase();
      if (excludeKeywords.some((bad) => lowerText.includes(bad.toLowerCase()))) continue;

      const explanation =
        summary.extract?.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') ||
        summary.description ||
        `Reference image of ${summary.title || candidate.title}.`;

      return {
        title: summary.title || candidate.title,
        imageUrl: imgUrl,
        sourceUrl:
          summary.content_urls?.desktop?.page ||
          `https://en.wikipedia.org/wiki/${encodeURIComponent(candidate.title.replace(/ /g, '_'))}`,
        explanation,
        lastUpdated: candidate.timestamp ? candidate.timestamp.slice(0, 10) : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Backwards-compatible helper returning verified GroundingSource items.
 */
export async function researchOpenWeb(
  query: string,
  maxResults = 6,
  analysisOverride?: QuestionAnalysis
): Promise<GroundingSource[]> {
  const report = await researchOpenWebVerified(query, maxResults, analysisOverride);
  return report.verifiedSources.map(
    ({ title, uri, snippet, provider, publishedDate, lastUpdated, freshness }) => ({
      title,
      uri,
      snippet,
      provider,
      publishedDate,
      lastUpdated,
      freshness,
    })
  );
}
