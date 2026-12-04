import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  OTHER_GROUP, addToDraft, draftChanged, draftPayload, filterLibrary, groupOf, isContentCard, isOnDashboard,
  libraryGroups, removeFromDraft, reorderDraft, startDraft, widgetCount,
} from '../src/pages/dashboard/dashboardPersonalization.js';

/**
 * Student dashboard personalization (frontend). The server owns access: the library it returns lists only entitled
 * widgets and every save is re-checked there. These tests cover the student's own choices and the editing UI.
 */
const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

const LIBRARY = [
  { key: 'dashboard.progress', label: 'Academic Momentum', description: 'GPA and degree progress.' },
  { key: 'dashboard.announcements', label: 'Course Announcements', description: 'Latest faculty announcements.' },
  { key: 'dashboard.tuition', label: 'Tuition & Accounts', description: 'Outstanding balance.' },
  { key: 'dashboard.new_widget', label: 'Brand New', description: 'Registered later.' },
];

describe('widget library', () => {
  it('groups widgets into sections; a newly registered widget lands under "More" without code changes', () => {
    assert.equal(groupOf('dashboard.progress'), 'Academics');
    assert.equal(groupOf('dashboard.announcements'), 'Communication');
    assert.equal(groupOf('dashboard.new_widget'), OTHER_GROUP);
    assert.deepEqual(libraryGroups(LIBRARY), ['Academics', 'Student Services', 'Communication', OTHER_GROUP]);
  });

  it('searches label and description, and filters by section', () => {
    assert.deepEqual(filterLibrary(LIBRARY, { query: 'gpa' }).map((w) => w.key), ['dashboard.progress']);
    assert.deepEqual(filterLibrary(LIBRARY, { query: '  ANNOUNCE ' }).map((w) => w.key), ['dashboard.announcements']);
    assert.deepEqual(filterLibrary(LIBRARY, { group: 'Student Services' }).map((w) => w.key), ['dashboard.tuition']);
    assert.deepEqual(filterLibrary(LIBRARY, { query: 'gpa', group: 'Communication' }), []);
    assert.equal(filterLibrary(LIBRARY).length, 4);
  });
});

describe('editing draft', () => {
  const visible = ['dashboard.progress', 'cms.banner-1', 'dashboard.announcements'];

  it('starts from what is on screen plus the saved hidden widgets', () => {
    const draft = startDraft(visible, ['dashboard.tuition', 'dashboard.progress']);
    assert.deepEqual(draft, { order: visible, hidden: ['dashboard.tuition'] });
    assert.equal(widgetCount(draft.order), 2, 'content cards are not widgets');
  });

  it('adds, removes and reorders; content cards can be moved but not removed', () => {
    let draft = startDraft(visible, ['dashboard.tuition']);
    draft = addToDraft(draft, 'dashboard.tuition');
    assert.deepEqual(draft.order.at(-1), 'dashboard.tuition');
    assert.deepEqual(draft.hidden, []);
    assert.equal(addToDraft(draft, 'dashboard.tuition').order.filter((k) => k === 'dashboard.tuition').length, 1, 'never twice');
    draft = removeFromDraft(draft, 'dashboard.progress');
    assert.ok(!isOnDashboard(draft, 'dashboard.progress'));
    assert.deepEqual(draft.hidden, ['dashboard.progress']);
    assert.equal(removeFromDraft(draft, 'cms.banner-1'), draft, 'content card stays');
    draft = reorderDraft(draft, ['dashboard.tuition', 'cms.banner-1', 'dashboard.announcements', 'dashboard.unknown']);
    assert.deepEqual(draft.order, ['dashboard.tuition', 'cms.banner-1', 'dashboard.announcements'], 'a reorder cannot introduce a widget');
    assert.ok(isContentCard('cms.banner-1') && !isContentCard('dashboard.tuition'));
  });

  it('notices changes, including a hide that keeps the order', () => {
    const initial = startDraft(visible, []);
    assert.equal(draftChanged(initial, initial), false);
    assert.equal(draftChanged(reorderDraft(initial, [...visible].reverse()), initial), true);
    assert.equal(draftChanged(removeFromDraft(initial, 'dashboard.announcements'), initial), true);
  });

  it('saves only widgets from the library: manipulated draft state cannot send an unentitled widget', () => {
    const tampered = { order: ['dashboard.library', 'dashboard.progress', 'cms.banner-1'], hidden: ['dashboard.calendar', 'dashboard.tuition'] };
    const payload = draftPayload(tampered, LIBRARY.map((w) => w.key));
    assert.deepEqual(payload, { order: ['dashboard.progress', 'cms.banner-1', 'dashboard.tuition'], hidden: ['dashboard.tuition'] });
    // (The server re-checks every key against the student's entitlements anyway.)
  });
});

describe('editing UI', () => {
  const dashboard = read('pages/dashboard/StudentDashboard.jsx');

  it('normal mode is a clean grid; rearranging only happens while customizing', () => {
    assert.match(dashboard, /disabled=\{!editing\}/);
    assert.match(dashboard, /editing=\{editing\}/);
    assert.match(dashboard, /renderItemActions=\{editing \? /);
    assert.doesNotMatch(dashboard, /Layout saved on this device only/, 'no silent device-only save');
  });

  it('a Customize dashboard action in the header, never in a read-only View-As tab', () => {
    assert.match(dashboard, /\{!readOnly && !editing && \(\s*<Chip\s+icon=\{<TuneRoundedIcon \/>\}\s+label=\{t\('Customize dashboard'\)\}/);
  });

  it('the library comes from the server; saving sends the hidden widgets and reloads; reset asks first', () => {
    assert.match(dashboard, /await dashboardApi\.getLayout\('student'\)/);
    assert.match(dashboard, /const \{ order, hidden \} = draftPayload\(draft, widgetLibrary\.widgets\.map\(\(widget\) => widget\.key\)\);\s*await layout\.persist\(order, \{ hidden \}\);/);
    assert.match(dashboard, /refetch\(\);/);
    assert.match(dashboard, /<ResetDashboardDialog open=\{resetOpen\}/);
    assert.match(dashboard, /await layout\.reset\(\{ throwOnError: true \}\);/);
    assert.match(dashboard, /isContentCard\(key\) \? null : \(\s*<RemoveWidgetButton/);
    assert.match(dashboard, /visibleWidgetCount === 0 && \(\s*<EmptyDashboardState/);
  });

  it('a save the server refuses is reverted and reported, not kept on the device', () => {
    const grid = read('components/dashboard/SortableDashboard.jsx');
    assert.match(grid, /await dashboardApi\.saveLayout\(dashboardKey, full, hidden\);\s*\} catch \(error\) \{\s*setSaved\(previousSaved\);\s*throw error;/);
    assert.match(read('services/api/dashboardApi.js'), /saveLayout: \(key, order, hidden\) => apiClient\.put\(`\/dashboard\/layout\/\$\{key\}`, hidden === undefined \? \{ order \} : \{ order, hidden \}\)/);
  });

  it('accessible controls: labelled buttons, keyboard grips, reduced motion', () => {
    const customizer = read('components/dashboard/DashboardCustomizer.jsx');
    assert.match(customizer, /aria-label=\{`Remove \$\{label\} from your dashboard`\}/);
    assert.match(customizer, /aria-label=\{`Add \$\{widget\.label\} to your dashboard`\}/);
    assert.match(customizer, /inputProps=\{\{ 'aria-label': 'Search widgets' \}\}/);
    assert.match(customizer, /aria-pressed=\{group === name\}/);
    const grid = read('components/dashboard/SortableDashboard.jsx');
    assert.match(grid, /prefers-reduced-motion: reduce/);
    assert.match(grid, /Use arrow keys to move\./);
    assert.match(grid, /opacity: editing \? 1 : \{ xs: 0\.7, md: 0 \}/, 'grips always visible while customizing (touch too)');
  });

  it('the faculty dashboard keeps its existing behaviour (no hidden list, no editing mode)', () => {
    const faculty = read('pages/faculty/FacultyDashboardPage.jsx');
    assert.match(faculty, /const saved = await layout\.persist\(next\);/);
    assert.doesNotMatch(faculty, /editing=|renderItemActions|hiddenWidgets/);
  });
});

describe('institution layout defaults (published CMS layout)', async () => {
  const { cmsLayoutFor } = await import('../src/pages/dashboard/dashboardPersonalization.js');
  const cms = { root: { props: { hidden: ['dashboard.library', 'dashboard.tuition'] } }, content: [] };

  it('default-hidden widgets stay hidden until the student places one themselves', () => {
    assert.equal(cmsLayoutFor(cms, [], []), cms, 'never customized: the institution default applies');
    assert.deepEqual(cmsLayoutFor(cms, ['dashboard.library', 'dashboard.progress'], []).root.props.hidden, ['dashboard.tuition']);
    assert.deepEqual(cmsLayoutFor(cms, ['dashboard.library'], ['dashboard.library']).root.props.hidden, ['dashboard.library', 'dashboard.tuition'], 'hidden by the student stays hidden');
    assert.equal(cmsLayoutFor(null, ['x'], []), null);
  });

  it('the student dashboard applies it before rendering', () => {
    assert.match(read('pages/dashboard/StudentDashboard.jsx'), /const cmsLayout = cmsLayoutFor\(useCmsDashboardLayout\('student'\), data\?\.layout \?\? \[\], data\?\.hiddenWidgets \?\? \[\]\);/);
  });
});
