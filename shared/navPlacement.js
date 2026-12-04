/**
 * Where a published Studio page appears in the portal sidebar, per portal. Shared by the API (validation) and the
 * portal (Studio settings and the sidebar), so both always agree on the allowed places.
 *
 * The default for every portal is the "Campus pages" section (`cms-pages`), exactly as before. A page can instead be
 * listed inside one of a portal's existing sections (Academics, Finance, …): it becomes one more link in that section,
 * never a new section. Only these ids are accepted; anything else means the default.
 *
 * Stored per page as { student?: id, faculty?: id, admin?: id }; a missing portal means the default.
 */

export const DEFAULT_NAV_SECTION = 'cms-pages';

/** Portals, the page audiences that reach each, and the sidebar sections a page may be placed in there. */
export const NAV_PORTALS = [
  {
    key: 'student',
    label: 'Student portal',
    audiences: ['students'],
    sections: [
      { id: 'academics', label: 'Academics' },
      { id: 'finance', label: 'Finance' },
      { id: 'campus', label: 'Campus' },
      { id: 'career', label: 'Career & Community' },
      { id: 'profile', label: 'Profile' },
    ],
  },
  {
    key: 'faculty',
    label: 'Faculty & staff portal',
    audiences: ['faculty', 'staff'],
    sections: [
      { id: 'faculty-teaching', label: 'Teaching' },
      { id: 'faculty-campus', label: 'Campus' },
      { id: 'faculty-profile', label: 'Profile' },
    ],
  },
  {
    key: 'admin',
    label: 'Administrator portal',
    audiences: ['staff'],
    sections: [{ id: 'admin-campus', label: 'Campus' }],
  },
];

const ALLOWED = Object.fromEntries(NAV_PORTALS.map((portal) => [portal.key, new Set(portal.sections.map((section) => section.id))]));

/** Keeps only known portals and allowed sections; the default is never stored. Always returns an object. */
export function normalizeNavPlacement(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [portal, allowed] of Object.entries(ALLOWED)) {
    const id = input[portal];
    if (typeof id === 'string' && allowed.has(id)) out[portal] = id;
  }
  return out;
}

/** The section id a page goes to in `portal` ('student' | 'faculty' | 'admin'). */
export const navSectionFor = (placement, portal) => normalizeNavPlacement(placement)[portal] ?? DEFAULT_NAV_SECTION;

/** "Academics (students) · Teaching (faculty & staff)", or '' when every portal uses the default. */
export function describeNavPlacement(placement) {
  const normal = normalizeNavPlacement(placement);
  return NAV_PORTALS.filter((portal) => normal[portal.key])
    .map((portal) => `${portal.sections.find((section) => section.id === normal[portal.key]).label} (${portal.label.replace(' portal', '').toLowerCase()})`)
    .join(' · ');
}
