import { DEFAULT_NAV_SECTION, navSectionFor } from '../../../shared/navPlacement.js';

/**
 * Sidebar placement of published Studio pages (plain functions, used by navigation.js and tested on their own).
 * A page joins the section chosen for this portal in Studio as one more link in that existing section, never as a
 * new section; by default, or when that section is not shown to this person, it is listed under Campus pages.
 */

export const cmsLink = (page) => ({ label: page.navLabel || page.title, path: `/pages/${page.slug}` });

/**
 * sections: one portal's sections; cmsPages: server-filtered, in Studio order; portal: 'student' | 'faculty' | 'admin';
 * placeInto: section ids allowed for this build (null = any); campusSection: the Campus pages section (without children).
 * Returns the sections (copies, with placed links appended) and the Campus pages section ([] when empty).
 */
export function placeCmsPages(sections, cmsPages, { portal, placeInto = null, campusSection }) {
  const out = sections.map((section) => (section.children ? { ...section, children: [...section.children] } : section));
  const campusPages = [];
  for (const page of cmsPages) {
    const target = navSectionFor(page.navPlacement, portal);
    const placed = target !== DEFAULT_NAV_SECTION && (!placeInto || placeInto.includes(target)) ? out.find((section) => section.id === target && section.children) : null;
    (placed ? placed.children : campusPages).push(cmsLink(page));
  }
  return { sections: out, pageSection: campusPages.length ? [{ ...campusSection, children: campusPages }] : [] };
}

/**
 * Multi-role accounts combine sections from several portals, each of which placed the Studio pages its own way.
 * Every page is listed exactly once: where it first appears in a placed section, otherwise under Campus pages
 * (also when the portal it was placed for contributes no such section here).
 */
export function reconcileCmsPages(groups, cmsPages, campusSection) {
  if (!cmsPages.length) return groups;
  const cmsPaths = new Set(cmsPages.map((page) => `/pages/${page.slug}`));
  const seen = new Set();
  const placedGroups = groups.map((group) => ({
    ...group,
    sections: group.sections.map((section) => {
      if (!section.children || section.id === DEFAULT_NAV_SECTION) return section;
      const children = section.children.filter((child) => {
        if (!cmsPaths.has(child.path)) return true;
        if (seen.has(child.path)) return false;
        seen.add(child.path);
        return true;
      });
      return children.length === section.children.length ? section : { ...section, children };
    }),
  }));
  const rest = cmsPages.filter((page) => !seen.has(`/pages/${page.slug}`)).map(cmsLink);
  let listed = false;
  const result = placedGroups.map((group) => ({
    ...group,
    sections: group.sections.flatMap((section) => {
      if (section.id !== DEFAULT_NAV_SECTION) return [section];
      listed = true;
      return rest.length ? [{ ...section, children: rest }] : [];
    }),
  }));
  if (!listed && rest.length) {
    const shared = result.find((group) => group.id === 'shared') ?? result[result.length - 1];
    shared.sections = [...shared.sections, { ...campusSection, children: rest }];
  }
  return result;
}
