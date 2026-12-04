import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { phoneWrapTabsSx, phoneSegmentedSx, PHONE as PHONE_KEY } from '../src/components/common/phoneLayout.js';

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const list = (dir) => readdirSync(new URL(`../src/${dir}`, import.meta.url)).filter((f) => f.endsWith('.jsx')).map((f) => `${dir}/${f}`);
const ADMIN_FILES = [...list('pages/admin'), ...list('pages/admin/analytics'), ...list('components/admin'), ...list('pages/studio'), 'components/analytics/parts.jsx'];
const PHONE = '@media (max-width:599.95px)';
const theme = { breakpoints: { down: (key) => (key === 'sm' ? PHONE : `down-${key}`) }, palette: { divider: '#ddd', primary: { main: '#00f', contrastText: '#fff' } } };

describe('Admin on phones: tables become cards, desktop untouched', () => {
  it('every Admin table renders through the phone card container (no sideways-scrolling table on a phone)', () => {
    const withTables = ADMIN_FILES.filter((file) => /<Table[\s>]/.test(read(file)));
    assert.ok(withTables.length >= 12, 'the Admin tables were found');
    for (const file of withTables) {
      const source = read(file);
      assert.match(source, /<ResponsiveTableContainer/, file);
      assert.doesNotMatch(source, /<TableContainer[\s>]/, `${file} still renders a plain TableContainer`);
    }
  });

  it('the card styles live only inside the phone media query', () => {
    const source = read('components/common/ResponsiveTable.jsx');
    for (const name of ['stackedTableSx', 'flushSx', 'tilesSx']) {
      const start = source.indexOf(`${name} = (theme) => ({`);
      assert.ok(start > 0, name);
      assert.match(source.slice(start, start + 120), /\(\{\s*\[theme\.breakpoints\.down\('sm'\)\]: \{/, `${name} is scoped to phones`);
    }
    // Labels come from the table's own headings; a column hidden at this width stays hidden; no row data is dropped.
    assert.match(source, /setAttribute\('data-label', text\)/);
    assert.match(source, /getComputedStyle\(cell\)\.display === 'none'/);
  });

  it('tab rows wrap into pills on phones only', () => {
    const sx = phoneWrapTabsSx(theme);
    assert.deepEqual(Object.keys(sx), [PHONE]);
    assert.equal(sx[PHONE]['& .MuiTabs-flexContainer'].flexWrap, 'wrap');
    for (const file of ['pages/admin/AdminSisPage.jsx', 'pages/admin/AdminMoodlePage.jsx', 'components/admin/adminDashboardSections.jsx', 'components/admin/AdminCommunicationCenter.jsx']) {
      assert.match(read(file), /phoneWrapTabsSx\]\}/, file);
    }
  });

  it('analytics tables keep every column on phones and offer sorting there', () => {
    const parts = read('components/analytics/parts.jsx');
    assert.doesNotMatch(parts, /column\.secondary \? \{ display: \{ xs: 'none'/, 'secondary columns are no longer hidden');
    assert.match(parts, /Sort by/);
    assert.match(parts, /<ResponsiveTableContainer flush layout="tiles"/);
  });

  it('the weekly heatmap turns upright on phones instead of scrolling sideways', () => {
    const charts = read('components/analytics/charts.jsx');
    assert.match(charts, /const vertical = useMediaQuery\(theme\.breakpoints\.down\('sm'\)/);
    assert.match(charts, /minWidth: 560/, 'the desktop heatmap is unchanged');
  });

  it('the Studio tool bar is a grid on phones and the unchanged scrolling row from sm up', () => {
    const rail = read('layouts/StudioRail.jsx');
    assert.match(rail, /display: \{ xs: 'grid', sm: 'flex' \}, gridTemplateColumns: 'repeat\(5, minmax\(0, 1fr\)\)', overflowX: \{ xs: 'visible', sm: 'auto' \}/);
  });
});

describe('Admin on phones: polish pass', () => {
  it('hidden table headings are 1px, never 100% tall (that made pages scroll far past their content)', () => {
    const source = read('components/common/ResponsiveTable.jsx');
    assert.match(source, /const visuallyHidden = \{ position: 'absolute', width: '1px', height: '1px'/);
    assert.doesNotMatch(source, /width: 1, height: 1/);
  });

  it('Users, Widget Entitlements and Sign-in render purpose-built phone layouts only below sm, the table/card otherwise', () => {
    for (const file of ['pages/admin/AdminUsersPage.jsx', 'pages/admin/AdminEntitlementsPage.jsx', 'pages/admin/AdminSignInPage.jsx']) {
      assert.match(read(file), /useMediaQuery\(useTheme\(\)\.breakpoints\.down\('sm'\), \{ noSsr: true \}\)/, file);
    }
    const users = read('pages/admin/AdminUsersPage.jsx');
    assert.match(users, /isPhone \? \(\s*<Stack spacing=\{1\.5\}>\s*\{users\.map\(\(user\) => \(\s*<MobileUserCard/);
    // Every row action is still reachable on a phone.
    for (const action of ['onAccess', 'onSystems', 'onImpersonate', 'onStatus', 'onTier']) assert.match(users, new RegExp(`${action}=\\{`), action);
    assert.match(read('pages/admin/AdminSignInPage.jsx'), /<PhoneProviderCard key=\{provider\.id\}/);
    assert.match(read('pages/admin/AdminEntitlementsPage.jsx'), /visibleWidgets\.map\(\(widget\) => \(\s*<Card key=\{widget\.id\} component="article"/);
  });

  it('analytics KPIs: aligned two-line headings on phones, one compact column below 360px', () => {
    const parts = read('components/analytics/parts.jsx');
    assert.match(parts, /minHeight: '2\.6em'/);
    assert.match(parts, /useMediaQuery\('\(max-width:359\.95px\)'/);
    assert.match(parts, /xs: 'repeat\(auto-fill, minmax\(min\(100%, 9\.25rem\), 1fr\)\)', sm: 'repeat\(2, minmax\(0, 1fr\)\)'/);
  });

  it('segmented filters fill the width on phones only', () => {
    const sx = phoneSegmentedSx(4);
    assert.deepEqual(Object.keys(sx), [PHONE_KEY]);
    assert.equal(PHONE_KEY, PHONE);
    assert.equal(sx[PHONE_KEY].gridTemplateColumns, 'repeat(4, minmax(0, 1fr))');
  });
});
