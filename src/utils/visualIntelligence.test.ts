import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVerifiedChartAsset,
  parseNumericalSeriesFromCsv,
  parseNumericalSeriesFromPrompt,
} from './visualIntelligence';

test('parseNumericalSeriesFromPrompt extracts verified label-value pairs without fabricating data', () => {
  const series = parseNumericalSeriesFromPrompt(
    'Create a bar chart of quarterly revenue: Q1 120, Q2 155, Q3 190, Q4 245'
  );
  assert.ok(series);
  assert.equal(series.chartType, 'bar');
  assert.equal(series.data.length, 4);
  assert.deepEqual(series.data[0], { label: 'Q1', value: 120 });
  assert.deepEqual(series.data[3], { label: 'Q4', value: 245 });

  const built = buildVerifiedChartAsset(series);
  assert.equal(built.asset.kind, 'chart');
  assert.match(built.summaryMarkdown, /Highest.*Q4.*245/i);
  assert.match(built.summaryMarkdown, /Lowest.*Q1.*120/i);
  assert.match(built.summaryMarkdown, /Average.*177\.5/i);
  assert.match(built.summaryMarkdown, /104\.2% increase/i);
});

test('parseNumericalSeriesFromPrompt returns null when no real numbers are provided', () => {
  const none = parseNumericalSeriesFromPrompt('Show me a bar chart of live NIFTY 50 prices today');
  assert.equal(none, null);
});

test('parseNumericalSeriesFromCsv builds chart from real attached CSV rows', () => {
  const csv = 'Month,Revenue\nJan,100\nFeb,140\nMar,175\nApr,220';
  const series = parseNumericalSeriesFromCsv(csv, 'sales.csv', true);
  assert.ok(series);
  assert.equal(series.chartType, 'line');
  assert.equal(series.data.length, 4);
  assert.equal(series.sourceLabel, 'Attached dataset: sales.csv');
});
