/**
 * Student dashboard personalization rules, as plain JavaScript (tested on their own).
 *
 * Which widgets a student MAY use is decided by the server (tier × admin-managed widget entitlements): the widget
 * library (GET /dashboard/layout/student) lists only those, and every save is re-checked there. This module only
 * shapes the student's own choice — which of those widgets to show, in what order — and how the library is browsed.
 *
 * Widget identity, label and description come from the server's widget definitions; the only thing kept here is
 * the library section each widget is listed under. A widget not listed below still works: it appears under "More".
 */

export const WIDGET_GROUPS = ['Academics', 'Planning & Schedule', 'Campus Life', 'Student Services', 'Communication'];
export const OTHER_GROUP = 'More';

const GROUP_OF = {
  'dashboard.progress': 'Academics',
  'dashboard.degree_progress': 'Academics',
  'dashboard.assignments': 'Academics',
  'dashboard.learning_path': 'Academics',
  'dashboard.schedule': 'Planning & Schedule',
  'dashboard.calendar': 'Planning & Schedule',
  'dashboard.advising': 'Planning & Schedule',
  'dashboard.library': 'Campus Life',
  'dashboard.achievements': 'Campus Life',
  'dashboard.opportunities': 'Campus Life',
  'dashboard.tuition': 'Student Services',
  'dashboard.financial_aid': 'Student Services',
  'dashboard.requests': 'Student Services',
  'dashboard.announcements': 'Communication',
  'dashboard.notifications': 'Communication',
  'dashboard.mail': 'Communication',
};

export const groupOf = (key) => GROUP_OF[key] ?? OTHER_GROUP;

/** Published CMS content cards are part of the institution's layout: they can be moved, not removed. */
export const isContentCard = (key) => key.startsWith('cms.');

/** The library sections that have at least one of these widgets, in display order. */
export function libraryGroups(widgets) {
  const present = new Set(widgets.map((widget) => groupOf(widget.key)));
  return [...WIDGET_GROUPS, OTHER_GROUP].filter((group) => present.has(group));
}

/** Search (label or description) and section filter for the widget library. */
export function filterLibrary(widgets, { query = '', group = 'ALL' } = {}) {
  const q = query.trim().toLowerCase();
  return widgets.filter((widget) => (group === 'ALL' || groupOf(widget.key) === group)
    && (!q || `${widget.label} ${widget.description ?? ''}`.toLowerCase().includes(q)));
}

/* ------------------------------------------------------------------ editing draft */

/** A draft starts from what is on screen (visible order) and the saved hidden widgets. */
export const startDraft = (visibleOrder, hidden = []) => ({ order: [...visibleOrder], hidden: hidden.filter((key) => !visibleOrder.includes(key)) });

/** Show a widget: it goes to the end of the dashboard. */
export const addToDraft = (draft, key) => ({
  order: draft.order.includes(key) ? draft.order : [...draft.order, key],
  hidden: draft.hidden.filter((other) => other !== key),
});

/** Hide a widget (content cards cannot be hidden). Its entitlement is untouched. */
export const removeFromDraft = (draft, key) => (isContentCard(key) ? draft : {
  order: draft.order.filter((other) => other !== key),
  hidden: draft.hidden.includes(key) ? draft.hidden : [...draft.hidden, key],
});

/** A drag-and-drop result: the new order of the cards on screen. */
export const reorderDraft = (draft, nextVisible) => ({ ...draft, order: nextVisible.filter((key) => draft.order.includes(key)) });

export const isOnDashboard = (draft, key) => draft.order.includes(key);

export const draftChanged = (draft, initial) => draft.order.join('|') !== initial.order.join('|') || [...draft.hidden].sort().join('|') !== [...initial.hidden].sort().join('|');

/**
 * What PUT /dashboard/layout/student receives: the full order (shown widgets first, then hidden ones, so a hidden
 * widget that is shown again has a place) and the hidden widgets. Only widgets from the library are sent.
 */
export function draftPayload(draft, libraryKeys) {
  const allowed = new Set(libraryKeys);
  const order = draft.order.filter((key) => isContentCard(key) || allowed.has(key));
  const hidden = draft.hidden.filter((key) => allowed.has(key) && !order.includes(key));
  return { order: [...order, ...hidden], hidden };
}

/** Count of widgets (not content cards) on the dashboard. */
export const widgetCount = (order) => order.filter((key) => !isContentCard(key)).length;

/**
 * A published CMS layout may hide widgets by default (institution presentation, not access). A widget the student
 * placed themselves (it is in their saved order and not in their hidden list) is shown anyway: the student's own
 * choice wins over a presentation default. It can only ever be a widget they are entitled to.
 */
export function cmsLayoutFor(cmsLayout, savedOrder = [], hidden = []) {
  const defaultHidden = cmsLayout?.root?.props?.hidden;
  if (!Array.isArray(defaultHidden) || !savedOrder.length) return cmsLayout;
  const placed = new Set(savedOrder.filter((key) => !hidden.includes(key)));
  return { ...cmsLayout, root: { ...cmsLayout.root, props: { ...cmsLayout.root.props, hidden: defaultHidden.filter((key) => !placed.has(key)) } } };
}
