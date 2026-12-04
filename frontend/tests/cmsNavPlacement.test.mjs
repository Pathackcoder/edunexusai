import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placeCmsPages, reconcileCmsPages } from '../src/layouts/cmsNav.js';

const CAMPUS = { id: 'cms-pages', label: 'Campus pages', pathPrefix: '/pages' };
const studentSections = () => [
  { id: 'dashboard', label: 'Dashboard', path: '/dashboard', isDirect: true },
  { id: 'academics', label: 'Academics', children: [{ label: 'Grades & GPA', path: '/academics/grades' }] },
  { id: 'finance', label: 'Finance', children: [{ label: 'Tuition & Payments', path: '/finance/tuition' }] },
];
const page = (slug, navPlacement, navLabel) => ({ slug, title: slug, navLabel, navPlacement });
const labels = (section) => section.children.map((c) => c.label);

describe('Studio pages in the sidebar', () => {
  it('default: every page under Campus pages, exactly as before', () => {
    const { sections, pageSection } = placeCmsPages(studentSections(), [page('academic-information'), page('student-resources', {})], { portal: 'student', campusSection: CAMPUS });
    assert.deepEqual(pageSection.map((s) => [s.id, labels(s)]), [['cms-pages', ['academic-information', 'student-resources']]]);
    assert.deepEqual(labels(sections[1]), ['Grades & GPA'], 'other sections untouched');
  });

  it('a page placed in an existing section becomes one more link there (no new section), in Studio order', () => {
    const pages = [page('academic-resources', { student: 'academics' }, 'Academic Resources'), page('aid-guide', { student: 'finance' }), page('news', {})];
    const { sections, pageSection } = placeCmsPages(studentSections(), pages, { portal: 'student', campusSection: CAMPUS });
    assert.deepEqual(labels(sections.find((s) => s.id === 'academics')), ['Grades & GPA', 'Academic Resources']);
    assert.deepEqual(sections.find((s) => s.id === 'academics').children[1].path, '/pages/academic-resources');
    assert.deepEqual(labels(sections.find((s) => s.id === 'finance')), ['Tuition & Payments', 'aid-guide']);
    assert.deepEqual(labels(pageSection[0]), ['news']);
    assert.equal(sections.length, 3, 'no section added');
  });

  it('falls back to Campus pages when the section is not shown (entitlement), not allowed here, or meant for another portal', () => {
    const pages = [page('careers-guide', { student: 'career' }), page('teaching-guide', { faculty: 'faculty-teaching' }), page('bad', { student: 'admin-access' })];
    const { pageSection } = placeCmsPages(studentSections(), pages, { portal: 'student', campusSection: CAMPUS });
    assert.deepEqual(labels(pageSection[0]), ['careers-guide', 'teaching-guide', 'bad']);
    const staff = placeCmsPages([{ id: 'faculty-teaching', children: [] }, { id: 'faculty-campus', children: [] }], [page('t', { faculty: 'faculty-teaching' })], { portal: 'faculty', placeInto: ['faculty-campus', 'faculty-profile'], campusSection: CAMPUS });
    assert.deepEqual(labels(staff.pageSection[0]), ['t'], 'staff do not see Teaching, so the page stays under Campus pages');
  });

  it('never mutates the sections it was given', () => {
    const original = studentSections();
    placeCmsPages(original, [page('x', { student: 'academics' })], { portal: 'student', campusSection: CAMPUS });
    assert.deepEqual(labels(original[1]), ['Grades & GPA']);
  });

  it('multi-role accounts: each page listed exactly once, where first placed, otherwise under Campus pages', () => {
    const pages = [page('both', { student: 'academics', faculty: 'faculty-teaching' }), page('admin-only', { admin: 'admin-campus' }), page('plain', {})];
    const groups = [
      { id: 'context-student', sections: [{ id: 'academics', children: [{ label: 'Grades', path: '/academics/grades' }, { label: 'both', path: '/pages/both' }] }] },
      { id: 'context-faculty', sections: [{ id: 'faculty-teaching', children: [{ label: 'both', path: '/pages/both' }] }] },
      { id: 'shared', sections: [{ id: 'faculty-campus', children: [] }, { ...CAMPUS, children: [{ label: 'plain', path: '/pages/plain' }] }] },
    ];
    const out = reconcileCmsPages(groups, pages, CAMPUS);
    const all = out.flatMap((g) => g.sections).flatMap((s) => (s.children ?? []).map((c) => c.path)).filter((p) => p.startsWith('/pages/'));
    assert.deepEqual(all.sort(), ['/pages/admin-only', '/pages/both', '/pages/plain'], 'every page once, none lost');
    assert.deepEqual(out[1].sections[0].children, [], 'the duplicate under Teaching is dropped');
    assert.deepEqual(labels(out[2].sections[1]), ['admin-only', 'plain'], 'a page placed in a section this account does not get is under Campus pages');
  });

  it('is wired into the sidebar builder and Studio settings (no page names hard-coded)', () => {
    const nav = readFileSync(new URL('../src/layouts/navigation.js', import.meta.url), 'utf8');
    assert.match(nav, /placeCmsPages\(personaSections, cmsPages/);
    assert.match(nav, /reconcileCmsPages\(groups, cmsPages, CMS_SECTION\)/);
    assert.doesNotMatch(nav, /academic-information|student-resources/);
    const studio = readFileSync(new URL('../src/pages/studio/StudioPagesList.jsx', import.meta.url), 'utf8');
    assert.match(studio, /<NavPlacementFields value=\{value\.navPlacement \?\? \{\}\}/);
    assert.match(readFileSync(new URL('../src/pages/studio/StudioPageEditor.jsx', import.meta.url), 'utf8'), /navPlacement: p\.navPlacement \?\? \{\}/);
  });
});
