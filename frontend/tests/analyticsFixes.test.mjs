import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { periodLabel } from '../src/components/analytics/format.js';
import { BROWSERS, BROWSER_LABELS, OPERATING_SYSTEMS, OS_LABELS } from '../../shared/analyticsAgent.js';
import { ROLE_KEYS, CONTEXT_KEYS, ROLE_LABELS } from '../../shared/analyticsCatalog.js';

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

describe('analytics headings name the selected period', () => {
  it('presets and custom ranges; an incomplete custom range falls back like the report request', () => {
    assert.equal(periodLabel({ range: '7d' }), 'in 7 days');
    assert.equal(periodLabel({ range: '30d' }), 'in 30 days');
    assert.equal(periodLabel({ range: '90d' }), 'in 90 days');
    assert.equal(periodLabel({ range: 'custom', from: '2026-11-01', to: '2026-11-20' }), 'in Nov 1 – Nov 20, 2026');
    assert.equal(periodLabel({ range: 'custom', from: '2026-11-20', to: '2026-11-01' }), 'in 30 days');
    assert.equal(periodLabel({ range: 'custom', from: '', to: '' }), 'in 30 days');
    assert.equal(periodLabel({}), 'in 30 days');
  });

  it('every KPI carries the period; panels opt in; the page provides it from the global filter only', () => {
    const parts = read('components/analytics/parts.jsx');
    assert.match(parts, /const heading = periodText \? `\$\{title\} \$\{periodText\}` : title;/);
    assert.match(parts, /if \(period && periodText\) subtitle = subtitle \? `\$\{subtitle\} \$\{periodText\}` : sentenceStart\(periodText\);/);
    assert.match(read('pages/admin/AdminAnalyticsPage.jsx'), /<PeriodContext\.Provider value=\{periodLabel\(filters\)\}>/);
    // Charts with their own time control do not take the global period.
    assert.doesNotMatch(read('pages/admin/analytics/LivePanels.jsx'), /<Panel period/);
    assert.match(read('pages/admin/analytics/UsageSplitPanel.jsx'), /<Panel period title=\{title\}/);
  });
});

describe('Total distinct users replaces Total logins', () => {
  it('uses the distinct-users KPI with the role and device filters, explained', () => {
    const overview = read('pages/admin/analytics/OverviewTab.jsx');
    assert.match(overview, /<Kpi title="Total distinct users" kpi=\{kpis\.distinctUsers\}/);
    assert.doesNotMatch(overview, /title="Total logins"/);
    assert.match(overview, /The role and device filters apply/);
  });
});

describe('browser and system charts show measured visits only', () => {
  it('no "Not recorded" category exists; unmeasured visits are excluded with a coverage note outside the chart', () => {
    assert.equal(BROWSER_LABELS.NOT_RECORDED, undefined);
    assert.equal(OS_LABELS.NOT_RECORDED, undefined);
    assert.ok(!BROWSERS.includes('NOT_RECORDED') && !OPERATING_SYSTEMS.includes('NOT_RECORDED'));
    const panel = read('pages/admin/analytics/UsageSplitPanel.jsx');
    assert.match(panel, /<DonutChart rows=\{rows\} total=\{split\.classified\}/, 'the donut and its percentages use the classified visits');
    assert.match(panel, /Based on \$\{formatNumber\(split\.classified\)\} of \$\{visits\(split\.total\)\}/);
    assert.match(panel, /\{note && <Typography variant="caption"/);
    assert.match(panel, /No \$\{things\} were measured in this period\./, 'empty state when nothing was measured');
  });

  it('tooltips, legend and centre all show category, count and share', () => {
    const charts = read('components/analytics/charts.jsx');
    assert.match(charts, /const sliceTip = \(row\) => `\$\{row\.label\}: \$\{format\(row\.value\)\} \$\{centerLabel\} \(\$\{formatShare\(row\.share\)\}\)`;/);
    assert.match(charts, /<title>\{sliceTip\(slice\)\}<\/title>/);
    assert.match(charts, /aria-label=\{`\$\{row\.label\}: \$\{format\(row\.value\)\} \(\$\{formatShare\(row\.share\)\}\)`\}/);
  });
});

describe('period filter switching', () => {
  it('choosing the default period (30 days) is remembered at once, so it is never undone by the stored filters', () => {
    const page = read('pages/admin/AdminAnalyticsPage.jsx');
    assert.match(page, /storeFilters\(filterQueryOf\(next\)\);\s*return next;/);
  });

  it('only the latest request writes state, so a slower earlier response never overwrites a newer selection', () => {
    const hook = read('hooks/useApiQuery.js');
    assert.match(hook, /const call = \+\+latest\.current;/);
    assert.match(hook, /if \(current\(\)\) setData\(result\);/);
    assert.match(hook, /if \(current\(\)\) setError\(caught\);/);
    assert.match(hook, /if \(current\(\)\) setLoading\(false\);/);
  });

  it('headings describe the figures on screen: each report carries the period it was requested for', () => {
    const shared = read('pages/admin/analytics/shared.jsx');
    assert.match(shared, /\{ \.\.\.report, periodLabel: label \}/);
    assert.match(shared, /<PeriodContext\.Provider value=\{data\.periodLabel\}>\{children\(data\)\}<\/PeriodContext\.Provider>/);
  });
});

describe('support ticket notifications open the ticket', () => {
  it('the help desk opens the ticket named in the address, loading it when it is outside the current filter', () => {
    const widget = read('components/admin/AdminSupportHelpdeskWidget.jsx');
    assert.match(widget, /const selectedId = params\.get\('ticket'\);/);
    assert.match(widget, /workflowApi\.getTicket\(selectedId\)/);
    assert.match(widget, /<TicketThread ticket=\{selected\} staffView onChanged=\{replace\} \/>/);
    assert.match(read('components/admin/adminDashboardSections.jsx'), /if \(value !== 'support'\) next\.delete\('ticket'\);/);
  });
});

describe('dashboard rows end on one line', () => {
  it('Grid2 stretches cards and stacked columns; the last (or grow) card takes the remaining height', () => {
    const parts = read('components/analytics/parts.jsx');
    assert.match(parts, /'& > \.MuiStack-root': \{ height: '100%' \}/);
    assert.match(parts, /'& > \.MuiStack-root:not\(:has\(> \[data-grow\]\)\) > \.MuiCard-root:last-child': \{ flexGrow: 1 \}/);
    for (const tab of ['ActivityTab', 'DevicesTab', 'HealthTab']) assert.doesNotMatch(read(`pages/admin/analytics/${tab}.jsx`), /align="start"/, tab);
  });
});

describe('Alumni is no longer offered', () => {
  it('is not an analytics role, filter or workspace (labels kept for history)', () => {
    assert.deepEqual(ROLE_KEYS, ['STUDENT', 'FACULTY', 'STAFF', 'ADMIN']);
    assert.ok(!CONTEXT_KEYS.includes('ALUMNI'));
    assert.equal(ROLE_LABELS.ALUMNI, 'Alumni');
    assert.match(read('pages/admin/analytics/shared.jsx'), /export const ROLE_OPTIONS = \['STUDENT', 'FACULTY', 'STAFF', 'ADMIN'\];/);
  });

  it('is not a choice in admin forms, sign-in mapping, audiences or public copy', () => {
    assert.doesNotMatch(read('pages/admin/AdminSignInPage.jsx'), /key: 'ALUMNI'/);
    assert.doesNotMatch(read('components/admin/AccountAccessDrawer.jsx'), /option\.key === 'ALUMNI'/);
    assert.match(read('components/admin/AdminDocumentsWidget.jsx'), /\{form\.audience === 'ALUMNI' && <MenuItem value="ALUMNI">Alumni \(no longer offered\)<\/MenuItem>\}/);
    for (const page of ['pages/public/GuestShell.jsx', 'pages/public/PublicLandingPage.jsx']) assert.doesNotMatch(read(page), /alumni/i, page);
    assert.match(read('pages/admin/AdminRolesPage.jsx'), /role\.retired &&/);
  });
});
