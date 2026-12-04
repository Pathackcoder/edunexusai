/**
 * Where a notification's "View details" goes. Links to the admin control centre (/admin?…) are followed in place when
 * the administrator is already on /dashboard and /dashboard shows that same control centre (a single-role
 * administrator): only the query changes (e.g. ?ops=support&ticket=<id>), so the dashboard is not rebuilt and the
 * ticket opens at once. Multi-role accounts have a different /dashboard, so their links are unchanged.
 */
export function inPlaceLink(link, { pathname, adminDashboardAtHome }) {
  if (!link || !adminDashboardAtHome || pathname !== '/dashboard') return link;
  const url = new URL(link, 'http://portal.invalid');
  if (url.origin !== 'http://portal.invalid' || url.pathname !== '/admin') return link;
  return `/dashboard${url.search}${url.hash}`;
}
