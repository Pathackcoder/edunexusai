import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, closeTestServer, login } from './helpers/testEnv.js';
import { placeableWidgets } from '../src/modules/dashboard/layoutService.js';

/**
 * Student dashboard personalization: students choose which of their ENTITLED widgets to show and in what order.
 * Admin-managed widget entitlements (student tier × widget entitlement rows) stay authoritative; every check below
 * goes through the real admin endpoint and the real session-derived identity.
 *
 * Seed: `student` is STANDARD (no dashboard.library / dashboard.calendar), `advanced` is ADVANCED (has both).
 */

const LAYOUT = '/dashboard/layout/student';
let prisma;
let admin;
let tokens;
let tiers;

const save = (token, body) => api(LAYOUT, { method: 'PUT', token, body });
const reset = (token) => api(LAYOUT, { method: 'DELETE', token });
const library = async (token) => (await api(LAYOUT, { token })).body.data;
const dashboard = async (token) => (await api('/dashboard/student', { token })).body.data;
const setEntitlement = (tierId, widgetKey, enabled) => api('/admin/widget-entitlements', { method: 'PATCH', token: admin, body: { updates: [{ tierId, widgetKey, enabled }] } });

before(async () => {
  ({ prisma } = await import('../src/db/prisma.js'));
  admin = await login('admin');
  tokens = { student: await login('student'), advanced: await login('advanced') };
  const rows = await prisma.studentTier.findMany({ where: { tenant: { slug: 'demo-university' } } });
  tiers = Object.fromEntries(rows.map((tier) => [tier.key, tier]));
  for (const token of Object.values(tokens)) await reset(token);
});

after(async () => {
  for (const token of Object.values(tokens)) await reset(token);
  // Restore anything a test switched off.
  await setEntitlement(tiers.ADVANCED.id, 'dashboard.library', true);
  await setEntitlement(tiers.STANDARD.id, 'dashboard.announcements', true);
  await closeTestServer();
});

describe('defaults and the widget library', () => {
  it('a student who never customized gets the default dashboard: every entitled widget, in entitlement order, nothing hidden', async () => {
    const lib = await library(tokens.student);
    const data = await dashboard(tokens.student);
    assert.deepEqual(lib.order, []);
    assert.deepEqual(lib.hidden, []);
    assert.deepEqual(data.hiddenWidgets, []);
    assert.deepEqual(lib.widgets.map((w) => w.key), data.widgets.filter((key) => key !== 'dashboard.mail' || lib.widgets.some((w) => w.key === key)));
    for (const key of lib.widgets.map((w) => w.key)) assert.ok(data.panels[key], `default panel ${key} is loaded`);
  });

  it('the library lists only the widgets the student is entitled to, with label and description', async () => {
    const standard = (await library(tokens.student)).widgets;
    const advanced = (await library(tokens.advanced)).widgets;
    assert.ok(!standard.some((w) => w.key === 'dashboard.library' || w.key === 'dashboard.calendar'), 'STANDARD: no ADVANCED widgets');
    assert.ok(advanced.some((w) => w.key === 'dashboard.library') && advanced.some((w) => w.key === 'dashboard.calendar'));
    assert.ok(!standard.some((w) => w.key.startsWith('feature.')), 'feature entitlements are not dashboard widgets');
    const progress = standard.find((w) => w.key === 'dashboard.progress');
    assert.equal(progress.label, 'Academic Momentum');
    assert.ok(progress.description);
  });
});

describe('personalizing', () => {
  it('hides, shows and reorders entitled widgets; hidden widgets are not loaded; the choice persists across sessions', async () => {
    const lib = await library(tokens.student);
    const keys = lib.widgets.map((w) => w.key);
    const order = [keys[2], keys[0], keys[1], ...keys.slice(3)];
    const res = await save(tokens.student, { order, hidden: [keys[1]] });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.order, order);
    assert.deepEqual(res.body.data.hidden, [keys[1]]);

    const relogin = await login('student'); // a new session (another device) sees the same dashboard
    const data = await dashboard(relogin);
    assert.deepEqual(data.layout.slice(0, order.length), order);
    assert.deepEqual(data.hiddenWidgets, [keys[1]]);
    assert.equal(data.panels[keys[1]], undefined, 'a hidden widget is not loaded');
    assert.ok(data.panels[keys[0]]);

    const shown = await save(relogin, { order, hidden: [] });
    assert.deepEqual(shown.body.data.hidden, []);
    assert.ok((await dashboard(relogin)).panels[keys[1]], 'shown again');
  });

  it('each student’s dashboard is their own', async () => {
    const mine = (await library(tokens.student)).widgets.map((w) => w.key);
    await save(tokens.student, { order: mine, hidden: [mine[0]] });
    await reset(tokens.advanced);
    assert.deepEqual((await library(tokens.advanced)).hidden, []);
    assert.deepEqual((await dashboard(tokens.advanced)).hiddenWidgets, []);
    assert.deepEqual((await library(tokens.student)).hidden, [mine[0]]);
  });

  it('reset restores the default and never grants a widget', async () => {
    const keys = (await library(tokens.student)).widgets.map((w) => w.key);
    await save(tokens.student, { order: [...keys].reverse(), hidden: keys.slice(0, 2) });
    const res = await reset(tokens.student);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { dashboardKey: 'student', order: [], hidden: [], updatedAt: null });
    const after = await library(tokens.student);
    assert.deepEqual(after.widgets.map((w) => w.key), keys, 'same entitlements after reset');
    assert.ok(!after.widgets.some((w) => w.key === 'dashboard.library'));
  });

  it('the faculty dashboard keeps saving its order (no hidden list sent) as before', async () => {
    const faculty = await login('faculty');
    const keys = (await api('/dashboard/layout/faculty', { token: faculty })).body.data.widgets.map((w) => w.key);
    assert.ok(keys.length > 1);
    const res = await api('/dashboard/layout/faculty', { method: 'PUT', token: faculty, body: { order: [...keys].reverse() } });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.hidden, []);
    await api('/dashboard/layout/faculty', { method: 'DELETE', token: faculty });
  });
});

describe('admin entitlements stay authoritative', () => {
  it('a student cannot add, order or hide a widget they are not entitled to (direct API request)', async () => {
    const keys = (await library(tokens.student)).widgets.map((w) => w.key);
    for (const body of [{ order: [...keys, 'dashboard.library'] }, { order: keys, hidden: ['dashboard.calendar'] }, { order: ['dashboard.opportunities'] }]) {
      const res = await save(tokens.student, body);
      assert.equal(res.status, 403, JSON.stringify(body));
      assert.equal(res.body.error.code, 'FORBIDDEN');
    }
    const data = await dashboard(tokens.student);
    assert.equal(data.panels['dashboard.library'], undefined);
    assert.ok(!data.widgets.includes('dashboard.library'));
  });

  it('a saved layout cannot make an unentitled widget render (manipulated frontend state)', async () => {
    // Even a key written straight into the stored layout is never loaded without the entitlement.
    const user = await prisma.user.findFirst({ where: { email: 'student@edunexus.ai' } });
    await prisma.dashboardLayout.upsert({
      where: { userId_dashboardKey: { userId: user.id, dashboardKey: 'student' } },
      create: { tenantId: user.tenantId, userId: user.id, dashboardKey: 'student', widgetOrder: ['dashboard.library', 'dashboard.calendar'], hiddenWidgets: [] },
      update: { widgetOrder: ['dashboard.library', 'dashboard.calendar'], hiddenWidgets: [] },
    });
    const data = await dashboard(tokens.student);
    assert.equal(data.panels['dashboard.library'], undefined);
    assert.equal(data.panels['dashboard.calendar'], undefined);
    await reset(tokens.student);
  });

  it('revoking an entitlement removes the widget at once; restoring it brings back the student’s own choice', async () => {
    const keys = (await library(tokens.advanced)).widgets.map((w) => w.key);
    const order = ['dashboard.library', ...keys.filter((key) => key !== 'dashboard.library')];
    await save(tokens.advanced, { order, hidden: [] });

    assert.equal((await setEntitlement(tiers.ADVANCED.id, 'dashboard.library', false)).status, 200);
    const revoked = await dashboard(tokens.advanced);
    assert.equal(revoked.panels['dashboard.library'], undefined, 'gone immediately, despite the saved layout');
    assert.ok(!(await library(tokens.advanced)).widgets.some((w) => w.key === 'dashboard.library'), 'and not offered in the library');
    const refused = await save(tokens.advanced, { order: keys });
    assert.equal(refused.status, 403, 'cannot be placed while revoked');

    // A save while revoked keeps the preference for later.
    const without = keys.filter((key) => key !== 'dashboard.library');
    const kept = await save(tokens.advanced, { order: without, hidden: [] });
    assert.ok(kept.body.data.order.includes('dashboard.library'), 'preference kept while revoked');

    assert.equal((await setEntitlement(tiers.ADVANCED.id, 'dashboard.library', true)).status, 200);
    const restored = await dashboard(tokens.advanced);
    assert.ok(restored.panels['dashboard.library'], 'available again');
    assert.ok(restored.layout.includes('dashboard.library'));
    await reset(tokens.advanced);
  });

  it('a hidden widget whose entitlement is revoked and restored comes back hidden', async () => {
    const keys = (await library(tokens.student)).widgets.map((w) => w.key);
    await save(tokens.student, { order: keys, hidden: ['dashboard.announcements'] });
    await setEntitlement(tiers.STANDARD.id, 'dashboard.announcements', false);
    assert.deepEqual((await library(tokens.student)).hidden, [], 'no longer listed while revoked');
    await save(tokens.student, { order: keys.filter((key) => key !== 'dashboard.announcements'), hidden: [] });
    await setEntitlement(tiers.STANDARD.id, 'dashboard.announcements', true);
    assert.deepEqual((await library(tokens.student)).hidden, ['dashboard.announcements'], 'the student’s choice survived');
    assert.deepEqual((await dashboard(tokens.student)).hiddenWidgets, ['dashboard.announcements']);
    await reset(tokens.student);
  });

  it('hiding a widget never changes an entitlement (the admin matrix is unchanged)', async () => {
    const before = (await api('/admin/widget-entitlements', { token: admin })).body.data.matrix;
    const keys = (await library(tokens.student)).widgets.map((w) => w.key);
    await save(tokens.student, { order: keys, hidden: keys });
    const after = (await api('/admin/widget-entitlements', { token: admin })).body.data.matrix;
    assert.deepEqual(after, before);
    await reset(tokens.student);
  });

  it('tiers keep their own widget sets (STANDARD vs ADVANCED unchanged)', async () => {
    const standard = new Set((await dashboard(tokens.student)).widgets);
    const advanced = new Set((await dashboard(tokens.advanced)).widgets);
    for (const key of standard) assert.ok(advanced.has(key), `ADVANCED keeps ${key}`);
    assert.ok(advanced.has('dashboard.library') && !standard.has('dashboard.library'));
  });
});

describe('validation and isolation', () => {
  it('rejects duplicates, malformed identifiers, extra fields and hiding content cards', async () => {
    const keys = (await library(tokens.student)).widgets.map((w) => w.key);
    const cases = [
      [{ order: [keys[0], keys[0]] }, 400],
      [{ order: keys, hidden: [keys[1], keys[1]] }, 400],
      [{ order: ['<script>'] }, 400],
      [{ order: ['Dashboard Library'] }, 400],
      [{ order: keys, userId: '00000000-0000-0000-0000-000000000000' }, 400],
      [{ order: keys, hidden: ['cms.banner-1'] }, 400],
    ];
    for (const [body, status] of cases) assert.equal((await save(tokens.student, body)).status, status, JSON.stringify(body));
    assert.equal((await save(tokens.student, { order: ['cms.banner-1', ...keys] })).status, 200, 'content cards may be ordered');
    await reset(tokens.student);
  });

  it('identity comes from the session: a student only ever reads and writes their own layout', async () => {
    const mine = (await library(tokens.student)).widgets.map((w) => w.key);
    await save(tokens.student, { order: mine, hidden: [mine[0]] });
    const users = await prisma.user.findMany({ where: { email: { in: ['student@edunexus.ai', 'student.advanced@edunexus.ai'] } }, select: { id: true, email: true, tenantId: true } });
    const rows = await prisma.dashboardLayout.findMany({ where: { userId: { in: users.map((u) => u.id) }, dashboardKey: 'student' } });
    assert.equal(rows.length, 1, 'only the saving student has a row');
    const owner = users.find((u) => u.id === rows[0].userId);
    assert.equal(owner.email, 'student@edunexus.ai');
    assert.equal(rows[0].tenantId, owner.tenantId, 'stored in the student’s own tenant');
    await reset(tokens.student);
  });

  it('entitlements never cross tenants: a tier of one institution grants nothing in another', async () => {
    const tier = tiers.ADVANCED;
    const auth = { tenantId: '00000000-0000-0000-0000-000000000000', studentProfileId: 'x', tierId: tier.id, userId: 'x', roles: ['STUDENT'] };
    assert.deepEqual(await placeableWidgets(auth, 'student'), []);
  });

  it('requires a session; a non-student gets an empty student library; View-As stays read-only', async () => {
    assert.equal((await api(LAYOUT)).status, 401);
    const faculty = await login('faculty');
    assert.deepEqual((await library(faculty)).widgets, []);
    assert.equal((await save(faculty, { order: ['dashboard.progress'] })).status, 403);
  });
});
