import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, closeTestServer, getTestServer, login } from './helpers/testEnv.js';
import { startCmsStub } from './helpers/cmsStub.js';
import { normalizeNavPlacement, navSectionFor, describeNavPlacement, DEFAULT_NAV_SECTION } from '../../shared/navPlacement.js';

/**
 * Sidebar placement of Studio pages. Every CMS call goes to the in-process CMS stub; the real Strapi is never contacted.
 * The placement is stored with the page layout (no CMS schema change) and exposed as the page setting `navPlacement`.
 */

const TOKEN = 'stub-cms-token-0123456789abcdef';
const MANAGE_TOKEN = 'stub-cms-manage-0123456789abcdef';
const ENV_KEYS = ['CMS_URL', 'CMS_API_TOKEN', 'CMS_MANAGE_API_TOKEN', 'CMS_ADMIN_URL', 'CMS_LAYOUTS_ENABLED', 'CMS_TIMEOUT_MS'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
let stub;
let tokens;

const pageBody = (over = {}) => ({
  title: 'Academic resources',
  slug: 'academic-resources',
  summary: 'Study help',
  template: 'information',
  audiences: { students: true, faculty: true, staff: true },
  showInNav: true,
  navLabel: 'Study resources',
  layout: { root: { props: {} }, content: [{ type: 'Heading', props: { id: 'h1', text: 'Study help' } }] },
  ...over,
});

before(async () => {
  await getTestServer();
  tokens = { admin: await login('admin'), student: await login('student'), faculty: await login('faculty') };
  stub = await startCmsStub({ token: TOKEN, manageToken: MANAGE_TOKEN });
  Object.assign(process.env, { CMS_URL: stub.url, CMS_API_TOKEN: TOKEN, CMS_MANAGE_API_TOKEN: MANAGE_TOKEN, CMS_ADMIN_URL: 'http://localhost:1338/admin', CMS_TIMEOUT_MS: '1000', CMS_LAYOUTS_ENABLED: 'false' });
});

after(async () => {
  for (const [key, value] of Object.entries(savedEnv)) process.env[key] = value ?? '';
  await stub?.close();
  await closeTestServer();
});

describe('navigation placement rules (shared)', () => {
  it('keeps only known portals and allowed sections; the default is never stored', () => {
    assert.deepEqual(normalizeNavPlacement({ student: 'academics', faculty: 'faculty-teaching', admin: 'admin-campus' }), { student: 'academics', faculty: 'faculty-teaching', admin: 'admin-campus' });
    assert.deepEqual(normalizeNavPlacement({ student: 'admin-access', faculty: 'academics', admin: 'cms-pages', alumni: 'campus' }), {}, 'a section from another portal, the default and unknown portals are dropped');
    assert.deepEqual(normalizeNavPlacement(null), {});
    assert.deepEqual(normalizeNavPlacement(['academics']), {});
    assert.equal(navSectionFor({ student: 'finance' }, 'student'), 'finance');
    assert.equal(navSectionFor({ student: 'finance' }, 'faculty'), DEFAULT_NAV_SECTION);
    assert.equal(describeNavPlacement({ student: 'academics' }), 'Academics (student)');
    assert.equal(describeNavPlacement({}), '');
  });
});

describe('Studio pages: sidebar placement', () => {
  let pageId;

  it('saves the placement as a page setting, stored with the layout, never visible in the layout itself', async () => {
    const res = await api('/studio/page', { method: 'POST', token: tokens.admin, body: pageBody({ navPlacement: { student: 'academics', faculty: 'nowhere' } }) });
    assert.equal(res.status, 201);
    pageId = res.body.data.id;
    assert.deepEqual(res.body.data.navPlacement, { student: 'academics' }, 'an invalid section falls back to the default');
    assert.equal(res.body.data.layout.root.props.navPlacement, undefined, 'the editor never sees it inside the layout');
    const call = [...stub.requests].reverse().find((r) => r.method === 'POST' && r.path === '/api/edunexus/content/page');
    assert.deepEqual(call.body.data.layout.root.props.navPlacement, { student: 'academics' }, 'stored with the layout');
    assert.equal(call.body.data.navPlacement, undefined, 'no new CMS field');
  });

  it('is delivered to the sidebar only once published, and only to the page audiences', async () => {
    assert.deepEqual((await api('/content/pages', { token: tokens.student })).body.data, [], 'drafts never reach the sidebar');
    await api(`/studio/page/${pageId}/publish`, { method: 'POST', token: tokens.admin });
    const nav = await api('/content/pages', { token: tokens.student });
    assert.deepEqual(nav.body.data.map((p) => [p.slug, p.navLabel, p.navPlacement]), [['academic-resources', 'Study resources', { student: 'academics' }]]);
    const live = await api('/content/pages/academic-resources', { token: tokens.student });
    assert.equal(live.status, 200);
    assert.equal(live.body.data.layout.root.props.navPlacement, undefined, 'the renderer gets a clean layout');
    assert.equal(live.body.data.layout.content[0].props.text, 'Study help');
  });

  it('a draft change of placement does not move the published page until it is published', async () => {
    const edit = await api(`/studio/page/${pageId}`, { method: 'PUT', token: tokens.admin, body: pageBody({ navPlacement: { student: 'finance' } }) });
    assert.equal(edit.status, 200);
    assert.deepEqual(edit.body.data.navPlacement, { student: 'finance' });
    assert.deepEqual((await api('/content/pages', { token: tokens.student })).body.data[0].navPlacement, { student: 'academics' });
    await api(`/studio/page/${pageId}/publish`, { method: 'POST', token: tokens.admin });
    assert.deepEqual((await api('/content/pages', { token: tokens.student })).body.data[0].navPlacement, { student: 'finance' });
  });

  it('back to the default: the placement is removed, and pages saved before this feature keep Campus pages', async () => {
    await api(`/studio/page/${pageId}`, { method: 'PUT', token: tokens.admin, body: pageBody({ navPlacement: {} }) });
    await api(`/studio/page/${pageId}/publish`, { method: 'POST', token: tokens.admin });
    assert.deepEqual((await api('/content/pages', { token: tokens.student })).body.data[0].navPlacement, {});
    const legacy = await api('/studio/page', { method: 'POST', token: tokens.admin, body: pageBody({ slug: 'older-page', title: 'Older page' }) });
    assert.deepEqual(legacy.body.data.navPlacement, {}, 'no placement sent = Campus pages');
  });

  it('a page hidden from an audience is not in their sidebar, wherever it is placed', async () => {
    await api(`/studio/page/${pageId}`, { method: 'PUT', token: tokens.admin, body: pageBody({ audiences: { students: false, faculty: true, staff: false }, navPlacement: { student: 'academics', faculty: 'faculty-teaching' } }) });
    await api(`/studio/page/${pageId}/publish`, { method: 'POST', token: tokens.admin });
    assert.deepEqual((await api('/content/pages', { token: tokens.student })).body.data, []);
    assert.deepEqual((await api('/content/pages', { token: tokens.faculty })).body.data.map((p) => p.navPlacement), [{ student: 'academics', faculty: 'faculty-teaching' }]);
  });
});
