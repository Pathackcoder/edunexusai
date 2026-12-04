/**
 * Global search: the portal's pages and features, and the matching and highlighting shared with the records the API
 * returns. Plain JavaScript (tested on its own).
 *
 * Pages come from the very navigation the sidebar shows this person (buildNavGroups: persona, entitlements, multi-role
 * contexts, published Campus pages), so search never offers a page the sidebar would not. A few deeper destinations
 * that the sidebar reaches only through a page (Analytics sections' own names, the administrator dashboard's
 * sections, integration settings) are added here for administrators, with the same access as their page.
 *
 * Every result has one shape: { id, type, group, title, breadcrumb?, subtitle?, path, keywords? }.
 */

export const MAX_PAGE_RESULTS = 8;

const fold = (value) => String(value ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const queryWords = (query) => fold(query).split(/[\s›>/,]+/).filter(Boolean);

/** Administrator-only destinations below the sidebar's own entries. */
function adminExtras({ canViewAnalytics }) {
  const analytics = (path) => (canViewAnalytics ? path : '/admin');
  return [
    // Admin dashboard sections (a Studio layout may rename them; these are their standard titles).
    { title: 'Communication & Delivery Analytics', group: 'Analytics', breadcrumb: canViewAnalytics ? 'Analytics › Communication' : 'Admin dashboard', path: analytics('/admin/analytics/communication'), keywords: 'notifications broadcasts read rate delivery' },
    { title: 'Emergency broadcast', group: 'Admin dashboard', breadcrumb: 'Admin dashboard', path: '/admin', keywords: 'urgent alert announcement campus-wide' },
    { title: 'Requests & approvals', group: 'Admin dashboard', breadcrumb: 'Admin dashboard › Operations', path: '/admin?ops=approvals', keywords: 'requests approvals queue petitions' },
    { title: 'Help desk', group: 'Admin dashboard', breadcrumb: 'Admin dashboard › Operations', path: '/admin?ops=support', keywords: 'support tickets helpdesk' },
    { title: 'Forms & surveys', group: 'Admin dashboard', breadcrumb: 'Admin dashboard › Operations', path: '/admin?ops=forms', keywords: 'forms surveys submissions' },
    { title: 'Resources & documents', group: 'Admin dashboard', breadcrumb: 'Admin dashboard › Operations', path: '/admin?ops=resources', keywords: 'resources documents handbook' },
    { title: 'Student interventions', group: 'Admin dashboard', breadcrumb: 'Admin dashboard › Operations', path: '/admin?ops=interventions', keywords: 'interventions follow-ups at risk' },
    { title: 'Student tiers', group: 'Admin dashboard', breadcrumb: 'Admin dashboard', path: '/admin', keywords: 'tiers standard advanced' },
    { title: 'Audit activity', group: 'Admin dashboard', breadcrumb: 'Admin dashboard', path: '/admin', keywords: 'audit log trail history' },
    // Integration settings.
    { title: 'CampusCore SIS integration', group: 'Integrations', breadcrumb: 'Integrations', path: '/admin/integrations/campuscore', keywords: 'sis student information system campuscore connection' },
    { title: 'Moodle integration', group: 'Integrations', breadcrumb: 'Integrations', path: '/admin/integrations/moodle', keywords: 'lms moodle courses connection' },
    { title: 'Studio', group: 'Portal Appearance', breadcrumb: 'Content & page builder', path: '/studio', keywords: 'cms pages content editor layout builder news' },
  ];
}

/**
 * Searchable pages for this person, from their sidebar groups (buildNavGroups output) and, for administrators, the
 * extras above. `analyticsSections` (label, path, description) adds each section's description as keywords.
 */
export function buildPageCatalog({ groups = [], support = [], isAdmin = false, canViewAnalytics = false, analyticsSections = [] } = {}) {
  const describe = new Map(analyticsSections.map((section) => [section.path, section.description]));
  const entries = [];
  const add = (entry) => entries.push({ type: 'page', ...entry, id: `page:${entry.path}:${entry.title}` });
  const walk = (sections, groupLabel) => {
    for (const section of sections) {
      if (!section) continue;
      // Analytics opens only for administrators given access by name; without it, its pages are not offered.
      if (section.id === 'admin-analytics' && !canViewAnalytics) continue;
      if (section.children?.length) {
        for (const child of section.children) {
          add({ title: child.label, group: section.label, breadcrumb: `${groupLabel} › ${section.label}`, path: child.path, keywords: describe.get(child.path) ?? '' });
        }
      } else if (section.path) {
        add({ title: section.label, group: groupLabel, breadcrumb: groupLabel, path: section.path, keywords: '' });
      }
    }
  };
  for (const group of groups) walk(group.sections ?? [], group.label);
  walk(support, 'Support');
  if (isAdmin) adminExtras({ canViewAnalytics }).forEach(add);
  // One entry per destination and title (a multi-role sidebar can list a page twice).
  const seen = new Set();
  return entries.filter((entry) => (seen.has(entry.id) ? false : seen.add(entry.id)));
}

/** How well an entry matches: 0 = not at all; titles beat breadcrumbs, which beat keywords. */
export function scoreEntry(entry, query) {
  const words = queryWords(query);
  if (!words.length) return 0;
  const title = fold(entry.title);
  const context = fold(`${entry.group ?? ''} ${entry.breadcrumb ?? ''}`);
  const keywords = fold(entry.keywords);
  let score = 0;
  for (const word of words) {
    if (title.startsWith(word)) score += 6;
    else if (new RegExp(`(^|[^a-z0-9])${escapeRegExp(word)}`).test(title)) score += 4;
    else if (title.includes(word)) score += 3;
    else if (context.includes(word)) score += 2;
    else if (keywords.includes(word)) score += 1;
    else return 0; // every word must match somewhere
  }
  if (title === fold(query).trim()) score += 10;
  return score;
}

/** The best-matching pages, grouped under their section, in score order. */
export function searchPages(catalog, query, limit = MAX_PAGE_RESULTS) {
  const ranked = catalog
    .map((entry) => ({ entry, score: scoreEntry(entry, query) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title))
    .slice(0, limit)
    .map((row) => row.entry);
  const groups = [];
  for (const entry of ranked) {
    let group = groups.find((g) => g.label === entry.group);
    if (!group) groups.push((group = { key: `pages:${entry.group}`, label: entry.group, results: [] }));
    group.results.push(entry);
  }
  return groups;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Split text into [{ text, match }] parts, marking every place a query word occurs (case- and accent-insensitive).
 * Used to highlight the matching text in every suggestion.
 */
export function highlightParts(text, query) {
  const value = String(text ?? '');
  const words = queryWords(query).sort((a, b) => b.length - a.length);
  if (!value || !words.length) return [{ text: value, match: false }];
  const folded = fold(value);
  // Folding can change length only for unusual characters; then no highlight rather than a misplaced one.
  if (folded.length !== value.length) return [{ text: value, match: false }];
  const marks = new Array(value.length).fill(false);
  for (const word of words) {
    let index = folded.indexOf(word);
    while (index !== -1) {
      for (let i = index; i < index + word.length; i += 1) marks[i] = true;
      index = folded.indexOf(word, index + word.length);
    }
  }
  const parts = [];
  for (let i = 0; i < value.length; i += 1) {
    const last = parts[parts.length - 1];
    if (last && last.match === marks[i]) last.text += value[i];
    else parts.push({ text: value[i], match: marks[i] });
  }
  return parts;
}

/** Records (from the API) and pages in one ordered list of groups, with each result's position for keyboard use. */
export function combineGroups(pageGroups = [], recordGroups = []) {
  const groups = [...pageGroups, ...recordGroups];
  let index = 0;
  return groups.map((group) => ({ ...group, results: group.results.map((result) => ({ ...result, index: index++ })) }));
}

/** Analytics kind for a result type (search.result_selected). */
export const SEARCH_KIND = { page: 'PAGE', person: 'PERSON', course: 'COURSE', event: 'EVENT', announcement: 'ANNOUNCEMENT', user: 'USER', ticket: 'TICKET' };
