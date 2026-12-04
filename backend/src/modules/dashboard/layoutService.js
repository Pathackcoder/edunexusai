import { prisma } from '../../db/prisma.js';
import { badRequest, forbidden } from '../../utils/errors.js';
import { resolveContextEntitlements } from '../entitlements/entitlementService.js';

/**
 * Per-user dashboard personalization: the order of the widgets and, on the student dashboard, which of them the
 * user chose to hide. It is presentation only. Which widgets a user MAY have is decided by entitlements (student
 * tier × admin-managed widget entitlements; role entitlements for faculty), re-read on every request:
 *
 *   - a save may only place or hide widgets the user is entitled to right now (403 otherwise);
 *   - hiding never revokes anything, and a revoked widget is never shown, whatever the saved layout says;
 *   - keys of widgets that are not available right now (an entitlement switched off) are kept, so restoring the
 *     entitlement brings back the widget where the user had it, shown or hidden as they left it.
 * Published CMS content cards (`cms.<id>`) may be ordered but are not widgets and cannot be hidden.
 */
export const DASHBOARD_KEYS = ['student', 'faculty'];
export const CMS_BLOCK_KEY = /^cms\.[A-Za-z0-9_-]{1,64}$/;

/**
 * The widgets this user may place on one dashboard right now: [{ key, label, description, route }], in the
 * entitlement order (the default layout). Identity and tier come from the session, never from the request.
 */
export async function placeableWidgets(auth, dashboardKey) {
  if (dashboardKey === 'student') {
    if (!auth.studentProfileId) return [];
    const { widgetDetails } = await resolveContextEntitlements({ tenantId: auth.tenantId, context: 'student', tierId: auth.tierId ?? null });
    const widgets = widgetDetails.filter((widget) => widget.category === 'dashboard');
    return widgets.map((widget) => ({ key: widget.key, label: widget.label, description: widget.description ?? null, route: widget.route ?? null }));
  }
  // The faculty dashboard: faculty, and administrators (who keep their faculty-dashboard access).
  if (!(auth.roles ?? []).some((role) => role === 'FACULTY' || role === 'ADMIN')) return [];
  const { widgets } = await resolveContextEntitlements({ tenantId: auth.tenantId, context: 'faculty' });
  return widgets.map((key) => ({ key, label: key, description: null, route: null }));
}

const rowOf = (userId, dashboardKey) => prisma.dashboardLayout.findUnique({ where: { userId_dashboardKey: { userId, dashboardKey } } });
const present = (dashboardKey, row) => ({ dashboardKey, order: row?.widgetOrder ?? [], hidden: row?.hiddenWidgets ?? [], updatedAt: row?.updatedAt ?? null });

export async function getLayout(auth, dashboardKey) {
  return present(dashboardKey, await rowOf(auth.userId, dashboardKey));
}

/** The layout plus the widget library: only the widgets this user is entitled to place. */
export async function getLayoutWithLibrary(auth, dashboardKey) {
  const [layout, widgets] = await Promise.all([getLayout(auth, dashboardKey), placeableWidgets(auth, dashboardKey)]);
  const available = new Set(widgets.map((widget) => widget.key));
  return { ...layout, hidden: layout.hidden.filter((key) => available.has(key)), widgets };
}

const duplicates = (keys) => keys.filter((key, index) => keys.indexOf(key) !== index);

/**
 * Save the order (and, when given, the hidden widgets). `hidden` omitted keeps the saved hidden set, so a client
 * that only reorders (the faculty dashboard) never un-hides anything.
 */
export async function saveLayout(auth, dashboardKey, { order, hidden }) {
  const dupes = [...new Set([...duplicates(order), ...duplicates(hidden ?? [])])];
  if (dupes.length) throw badRequest(`Each widget may appear only once: ${dupes.join(', ')}.`, { duplicates: dupes });
  const cmsHidden = (hidden ?? []).filter((key) => CMS_BLOCK_KEY.test(key));
  if (cmsHidden.length) throw badRequest('Published content cards are part of the institution’s layout and cannot be hidden.', { keys: cmsHidden });

  const placeable = new Set((await placeableWidgets(auth, dashboardKey)).map((widget) => widget.key));
  const denied = [...order.filter((key) => !CMS_BLOCK_KEY.test(key)), ...(hidden ?? [])].filter((key) => !placeable.has(key));
  if (denied.length) throw forbidden(`These widgets are not available to you: ${[...new Set(denied)].join(', ')}.`);

  const existing = await rowOf(auth.userId, dashboardKey);
  const unavailable = (key) => !placeable.has(key) && !CMS_BLOCK_KEY.test(key);
  // Preferences for widgets that are not available right now are kept for when they return.
  const widgetOrder = [...order, ...(existing?.widgetOrder ?? []).filter((key) => unavailable(key) && !order.includes(key))];
  const hiddenWidgets = hidden === undefined
    ? existing?.hiddenWidgets ?? []
    : [...hidden, ...(existing?.hiddenWidgets ?? []).filter((key) => unavailable(key) && !hidden.includes(key))];

  const row = await prisma.dashboardLayout.upsert({
    where: { userId_dashboardKey: { userId: auth.userId, dashboardKey } },
    create: { tenantId: auth.tenantId, userId: auth.userId, dashboardKey, widgetOrder, hiddenWidgets },
    update: { widgetOrder, hiddenWidgets },
  });
  return present(dashboardKey, row);
}

/** Back to the default: the entitlement order (and any published CMS layout), nothing hidden. */
export async function resetLayout(auth, dashboardKey) {
  await prisma.dashboardLayout.deleteMany({ where: { userId: auth.userId, dashboardKey } });
  return present(dashboardKey, null);
}
