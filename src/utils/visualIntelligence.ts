import type { ChatVisualAsset, VisualChartDatum } from '../types/bharat';

export interface ParsedNumericalSeries {
  title: string;
  unit?: string;
  chartType: 'bar' | 'line';
  data: VisualChartDatum[];
  sourceLabel: string;
}

const MONTH_OR_QUARTER_RE =
  /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|q[1-4]|20\d{2}|week\s*\d+|day\s*\d+|mon|tue|wed|thu|fri|sat|sun)\b/i;

function cleanLabel(raw: string): string {
  return raw
    .replace(/^[\s•\-*]+/, '')
    .replace(/[:=\s]+$/, '')
    .trim()
    .slice(0, 28);
}

/**
 * Extracts strictly REAL, user-supplied numerical label-value pairs from a prompt.
 * Never fabricates or guesses data points.
 */
export function parseNumericalSeriesFromPrompt(prompt: string): ParsedNumericalSeries | null {
  const trimmed = prompt.trim();
  const wantsLine = /\b(line\s*chart|trend|over\s*time|time\s*series|growth\s*curve)\b/i.test(trimmed);

  // Detect optional currency / percentage unit mentioned in prompt
  let unit: string | undefined;
  if (/₹|\binr\b|\brupees?\b/i.test(trimmed)) unit = '₹';
  else if (/\$|\busd\b|\bdollars?\b/i.test(trimmed)) unit = '$';
  else if (/%|\bpercent(?:age)?\b/i.test(trimmed)) unit = '%';

  // Pattern A: "Label: 120, Label 2: 150" or "Q1 120, Q2 155, Q3 190" or "Jan = 40; Feb = 55"
  const afterColon = trimmed.includes(':') ? trimmed.slice(trimmed.indexOf(':') + 1) : trimmed;
  const candidateBody = afterColon.trim().length >= 8 ? afterColon : trimmed;

  const pairRegex =
    /(?:^|[,;\n|])\s*([A-Za-z][A-Za-z0-9 &.+/-]{0,24}?)\s*(?::|=|->|-|\s)\s*[₹$€£]?\s*(-?\d+(?:,\d{3})*(?:\.\d+)?)\s*%?(?=\s*(?:[,;\n|]|$))/g;

  const pairs: VisualChartDatum[] = [];
  let match: RegExpExecArray | null;
  pairRegex.lastIndex = 0;
  while ((match = pairRegex.exec(candidateBody)) !== null) {
    const label = cleanLabel(match[1]);
    const numeric = Number(match[2].replace(/,/g, ''));
    if (
      label.length >= 1 &&
      Number.isFinite(numeric) &&
      !/^(create|make|plot|draw|show|generate|give|chart|graph|bar|line|of|for|a|an|the|me|with|values|data)$/i.test(
        label
      )
    ) {
      pairs.push({ label, value: numeric });
    }
  }

  // Fallback Pattern B: inline pairs without leading commas like "Q1 120, Q2 155, Q3 190, Q4 245"
  if (pairs.length < 2) {
    const tokens = candidateBody
      .split(/[,;\n|]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const fallbackPairs: VisualChartDatum[] = [];
    for (const seg of tokens) {
      const m = seg.match(
        /^(?:and\s+)?([A-Za-z0-9][A-Za-z0-9 &.+/-]{0,24}?)\s*(?::|=|\s+)\s*[₹$€£]?\s*(-?\d+(?:,\d{3})*(?:\.\d+)?)\s*%?$/
      );
      if (m) {
        const label = cleanLabel(m[1]).replace(
          /^(?:create|make|plot|draw|show|generate|a|an|the|bar|line|chart|graph|of|for|with)\s+/i,
          ''
        );
        const val = Number(m[2].replace(/,/g, ''));
        if (label && Number.isFinite(val)) {
          fallbackPairs.push({ label, value: val });
        }
      }
    }
    if (fallbackPairs.length >= 2) {
      pairs.length = 0;
      pairs.push(...fallbackPairs);
    }
  }

  if (pairs.length < 2 || pairs.length > 24) {
    return null;
  }

  // Extract a clean chart title from the part before ":" or from the prompt stem
  let title = 'Data Visualization';
  if (trimmed.includes(':')) {
    const prefix = trimmed
      .slice(0, trimmed.indexOf(':'))
      .replace(
        /^(?:please\s+)?(?:create|make|plot|draw|show|generate|build|display)\s+(?:me\s+)?(?:a|an|the)?\s*(?:bar\s*chart|line\s*chart|chart|graph|plot|diagram)?\s*(?:of|for|showing)?\s*/i,
        ''
      )
      .trim();
    if (prefix.length >= 2 && prefix.length <= 70) {
      title = prefix.charAt(0).toUpperCase() + prefix.slice(1);
    }
  }

  const looksSequential = pairs.every((p) => MONTH_OR_QUARTER_RE.test(p.label));
  const chartType: 'bar' | 'line' = wantsLine || (looksSequential && pairs.length >= 5) ? 'line' : 'bar';

  return {
    title,
    unit,
    chartType,
    data: pairs,
    sourceLabel: 'User-provided numerical data',
  };
}

/**
 * Extracts a chart series from an attached CSV/JSON dataset when the user asks to visualize it.
 */
export function parseNumericalSeriesFromCsv(
  rawText: string,
  filename: string,
  wantsLine = false
): ParsedNumericalSeries | null {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 3) return null;

  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  if (headers.length < 2) return null;

  const rows = lines.slice(1, 21).map((line) =>
    line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''))
  );

  // Find first numeric column (preferring index >= 1)
  let numColIdx = -1;
  for (let c = 1; c < headers.length; c++) {
    const validNums = rows.filter((r) => r[c] !== undefined && r[c] !== '' && Number.isFinite(Number(r[c]))).length;
    if (validNums >= Math.ceil(rows.length * 0.7)) {
      numColIdx = c;
      break;
    }
  }
  if (numColIdx === -1) return null;

  const data: VisualChartDatum[] = [];
  for (const r of rows) {
    const label = cleanLabel(r[0] || `Row ${data.length + 1}`);
    const val = Number(r[numColIdx]);
    if (label && Number.isFinite(val)) {
      data.push({ label, value: val });
    }
  }
  if (data.length < 2) return null;

  return {
    title: `${headers[numColIdx]} by ${headers[0]}`,
    chartType: wantsLine ? 'line' : 'bar',
    data,
    sourceLabel: `Attached dataset: ${filename}`,
  };
}

function formatNumberValue(val: number, unit?: string): string {
  const formatted = Number.isInteger(val) ? val.toLocaleString('en-US') : val.toFixed(2);
  if (!unit) return formatted;
  if (unit === '%') return `${formatted}%`;
  return `${unit}${formatted}`;
}

/**
 * Converts verified real data into a ChatVisualAsset with a clear factual explanation.
 */
export function buildVerifiedChartAsset(series: ParsedNumericalSeries): {
  asset: ChatVisualAsset;
  summaryMarkdown: string;
} {
  const values = series.data.map((d) => d.value);
  const sum = values.reduce((acc, v) => acc + v, 0);
  const mean = sum / values.length;
  const maxItem = series.data.reduce((a, b) => (b.value > a.value ? b : a), series.data[0]);
  const minItem = series.data.reduce((a, b) => (b.value < a.value ? b : a), series.data[0]);

  const first = series.data[0];
  const last = series.data[series.data.length - 1];
  let trendText = '';
  if (first.value !== 0 && series.data.length >= 2) {
    const changePct = ((last.value - first.value) / Math.abs(first.value)) * 100;
    const dir = changePct > 0 ? 'increase' : changePct < 0 ? 'decrease' : 'no net change';
    trendText =
      changePct === 0
        ? ` No net change from **${first.label}** to **${last.label}**.`
        : ` Overall **${Math.abs(changePct).toFixed(1)}% ${dir}** from **${first.label}** (${formatNumberValue(
            first.value,
            series.unit
          )}) to **${last.label}** (${formatNumberValue(last.value, series.unit)}).`;
  }

  const explanation = `This ${series.chartType} chart plots ${series.data.length} verified data points from ${series.sourceLabel}. Highest: ${maxItem.label} (${formatNumberValue(
    maxItem.value,
    series.unit
  )}); lowest: ${minItem.label} (${formatNumberValue(minItem.value, series.unit)}); average: ${formatNumberValue(
    Number(mean.toFixed(2)),
    series.unit
  )}.`;

  const asset: ChatVisualAsset = {
    id: `chart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'chart',
    title: series.title,
    explanation,
    sourceLabel: series.sourceLabel,
    chartType: series.chartType,
    unit: series.unit,
    data: series.data,
  };

  const rowsMd = series.data
    .map((d) => `| ${d.label} | ${formatNumberValue(d.value, series.unit)} |`)
    .join('\n');

  const summaryMarkdown = `### ${series.title}

Here is the ${series.chartType} chart based strictly on your provided data:

- **Highest:** **${maxItem.label}** at **${formatNumberValue(maxItem.value, series.unit)}**
- **Lowest:** **${minItem.label}** at **${formatNumberValue(minItem.value, series.unit)}**
- **Average:** **${formatNumberValue(Number(mean.toFixed(2)), series.unit)}** across **${series.data.length}** entries${trendText ? `\n- **Trend:**${trendText}` : ''}

| Category | Value |
| --- | --- |
${rowsMd}`;

  return { asset, summaryMarkdown };
}
