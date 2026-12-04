import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPageCatalog, combineGroups, highlightParts, scoreEntry, searchPages } from '../src/components/search/searchCatalog.js';
import { ANALYTICS_SECTIONS } from '../src/pages/admin/analytics/sections.js';
import {
  CALENDAR_FILTERS, eventsInMonth, eventsOnDate, formatEventDates, monthCells, monthOf, nextEventAfter, shiftMonth, todayIn,
} from '../src/components/calendar/calendarModel.js';

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

/* Navigation groups in the shape buildNavGroups returns (what the sidebar shows this person). */
const adminNav = {
  groups: [{ label: 'Administration', sections: [
    { id: 'admin-dashboard', label: 'Dashboard', path: '/dashboard', isDirect: true },
    { id: 'admin-access', label: 'Access Control', children: [{ label: 'Users', path: '/admin/users' }, { label: 'Roles & Permissions', path: '/admin/roles' }] },
    { id: 'admin-analytics', label: 'Analytics', children: ANALYTICS_SECTIONS.map((s) => ({ label: s.label, path: s.path })) },
  ] }],
  support: [{ id: 'help', label: 'Help & Support', children: [{ label: 'FAQs', path: '/help' }] }, { id: 'mail', label: 'Mail', path: '/mail' }],
};
const studentNav = {
  groups: [{ label: 'Student workspace', sections: [
    { id: 'academics', label: 'Academics', children: [{ label: 'Academic Calendar', path: '/academics/calendar' }, { label: 'Grades & GPA', path: '/academics/grades' }] },
  ] }],
  support: [{ id: 'mail', label: 'Mail', path: '/mail' }],
};

describe('global search: pages and features', () => {
  it('finds a nested feature under its section heading, with a breadcrumb (the requested example)', () => {
    const catalog = buildPageCatalog({ ...adminNav, isAdmin: true, canViewAnalytics: true, analyticsSections: ANALYTICS_SECTIONS });
    const groups = searchPages(catalog, 'Communication & Delivery Analytics');
    assert.equal(groups[0].label, 'Analytics');
    assert.equal(groups[0].results[0].title, 'Communication & Delivery Analytics');
    assert.equal(groups[0].results[0].path, '/admin/analytics/communication');
    assert.equal(groups[0].results[0].breadcrumb, 'Analytics › Communication');
    const roles = searchPages(catalog, 'roles')[0].results[0];
    assert.deepEqual([roles.title, roles.breadcrumb, roles.path], ['Roles & Permissions', 'Administration › Access Control', '/admin/roles']);
  });

  it('offers only what this person\'s navigation offers: no admin pages for a student, no Analytics without access', () => {
    const student = buildPageCatalog({ ...studentNav, isAdmin: false });
    for (const term of ['analytics', 'roles', 'users', 'studio', 'help desk', 'integration']) assert.deepEqual(searchPages(student, term), [], term);
    assert.equal(searchPages(student, 'calendar')[0].results[0].path, '/academics/calendar');
    const adminWithoutAnalytics = buildPageCatalog({ ...adminNav, isAdmin: true, canViewAnalytics: false, analyticsSections: ANALYTICS_SECTIONS });
    assert.ok(!adminWithoutAnalytics.some((entry) => entry.path.startsWith('/admin/analytics')));
    assert.equal(searchPages(adminWithoutAnalytics, 'delivery analytics')[0].results[0].path, '/admin', 'the dashboard widget instead');
  });

  it('ranks title matches first, requires every word, and limits results', () => {
    const catalog = buildPageCatalog({ ...adminNav, isAdmin: true, canViewAnalytics: true, analyticsSections: ANALYTICS_SECTIONS });
    assert.ok(scoreEntry({ title: 'Users', group: 'Access Control' }, 'users') > scoreEntry({ title: 'People & activity', group: 'Analytics', keywords: 'users' }, 'users'));
    assert.equal(scoreEntry({ title: 'Users' }, 'users zzz'), 0);
    assert.ok(searchPages(catalog, 'a', 3).flatMap((g) => g.results).length <= 3);
    assert.equal(new Set(catalog.map((e) => e.id)).size, catalog.length, 'no duplicates');
  });

  it('highlights matching text (case- and accent-insensitive) and numbers results for the keyboard', () => {
    assert.deepEqual(highlightParts('Grades & GPA', 'gra'), [{ text: 'Gra', match: true }, { text: 'des & GPA', match: false }]);
    assert.deepEqual(highlightParts('Café hours', 'cafe').filter((p) => p.match).map((p) => p.text), ['Café']);
    const combined = combineGroups([{ key: 'a', label: 'A', results: [{ id: 1 }, { id: 2 }] }], [{ key: 'b', label: 'B', results: [{ id: 3 }] }]);
    assert.deepEqual(combined.flatMap((g) => g.results.map((r) => r.index)), [0, 1, 2]);
  });

  it('one reusable component in the header, built from the sidebar\'s navigation, with debounced, cancellable record requests', () => {
    const header = read('layouts/Header.jsx');
    assert.match(header, /<GlobalSearch \/>/);
    assert.match(header, /<GlobalSearch variant="overlay" autoFocus/);
    assert.doesNotMatch(header, /directoryApi\.search\(\)|quickNavMatches/, 'no whole-directory download, no hard-coded page list');
    const search = read('components/search/GlobalSearch.jsx');
    assert.match(search, /buildNavGroups\(\{ isAdmin, isFaculty, can, canIn/);
    assert.match(search, /setTimeout\(async \(\) => \{/);
    assert.match(search, /controller\.abort\(\);/);
    assert.match(search, /role: 'combobox'/);
    assert.match(search, /'aria-activedescendant'/);
    assert.match(search, /event\.key === 'Escape'/);
  });
});

describe('academic calendar', () => {
  it('opens on today\'s month in the institution\'s timezone, never a fixed month', () => {
    // 2026-12-01 03:00 UTC is still November 30 in New York.
    assert.equal(todayIn('America/New_York', new Date('2026-12-01T03:00:00Z')), '2026-11-30');
    assert.equal(todayIn('Pacific/Kiritimati', new Date('2026-11-30T12:00:00Z')), '2026-12-01');
    assert.deepEqual(monthOf('2026-11-30'), { year: 2026, month: 10 });
    const grid = read('components/calendar/CalendarGrid.jsx');
    assert.doesNotMatch(grid, /new Date\(2026|day === 15/, 'no hard-coded month or day');
    assert.match(grid, /useState\(\(\) => monthOf\(focusDate \?\? today\)\)/);
    assert.match(read('pages/academics/CalendarPage.jsx'), /sisApi\.calendarMeta\(\)/);
  });

  it('builds whole weeks with real dates across year boundaries', () => {
    const jan = monthCells({ year: 2027, month: 0 });
    assert.equal(jan[0].date, '2026-12-27');
    assert.equal(jan.filter((c) => c.inMonth).length, 31);
    const dec = monthCells({ year: 2026, month: 11 });
    assert.equal(dec.at(-1).date, '2027-01-02');
    assert.deepEqual(shiftMonth({ year: 2026, month: 11 }, 1), { year: 2027, month: 0 });
    assert.deepEqual(shiftMonth({ year: 2027, month: 0 }, -1), { year: 2026, month: 11 });
  });

  const events = [
    { id: 'x', title: 'Final examinations', date: '2026-12-07', endDate: '2026-12-11', categoryKey: 'EXAM' },
    { id: 'y', title: 'Final grades due', date: '2026-12-16', endDate: null, categoryKey: 'DEADLINE' },
    { id: 'z', title: 'Reading days', date: '2026-10-15', endDate: '2026-10-16', categoryKey: 'HOLIDAY' },
    { id: 'w', title: 'Winter break', date: '2026-12-21', endDate: '2027-01-03', categoryKey: 'HOLIDAY' },
  ];

  it('places multi-day events on every day, and the agenda lists what touches the month', () => {
    assert.deepEqual(['2026-12-06', '2026-12-07', '2026-12-11', '2026-12-12'].map((d) => eventsOnDate(events, d).length), [0, 1, 1, 0]);
    assert.deepEqual(eventsInMonth(events, { year: 2026, month: 11 }).map((e) => e.id), ['x', 'y', 'w']);
    assert.deepEqual(eventsInMonth(events, { year: 2027, month: 0 }).map((e) => e.id), ['w'], 'continues into January');
    assert.deepEqual(eventsInMonth(events, { year: 2026, month: 10 }), [], 'an empty month stays empty (nothing invented)');
    assert.equal(nextEventAfter(events, '2026-11-30').id, 'x');
    assert.equal(formatEventDates(events[0]), 'Mon, Dec 7 – Fri, Dec 11');
  });

  it('filters by CampusCore\'s own categories', () => {
    assert.deepEqual(CALENDAR_FILTERS.map((f) => f.id), ['all', 'ACADEMIC', 'DEADLINE', 'EXAM', 'HOLIDAY', 'EVENT']);
    assert.match(read('components/sis/sisData.js'), /categoryKey: e\.category \?\? null/);
    assert.match(read('components/calendar/CalendarGrid.jsx'), /events\.filter\(\(event\) => event\.categoryKey === category\)/);
  });
});
