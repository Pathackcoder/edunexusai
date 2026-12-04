import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, closeTestServer, login } from './helpers/testEnv.js';
import { MULTI_ROLE_PASSWORD, createMultiRoleUser, removeMultiRoleUsers } from './helpers/multiRole.js';

/**
 * Alumni is no longer offered by the portal. It can never be assigned anew (any source, any interface), it is not a
 * choice in forms, audiences or analytics filters, and nothing historical is deleted: an account that already holds it
 * keeps it until an administrator removes it.
 */

let admin;
let prisma;
let legacy;
let student;

before(async () => {
  ({ prisma } = await import('../src/db/prisma.js'));
  admin = await login('admin');
  // A historical holder (created directly, as an older record would be).
  legacy = await createMultiRoleUser({ key: 'retired.alumna', firstName: 'Ada', roles: ['ALUMNI', 'STAFF'] });
  student = await createMultiRoleUser({ key: 'retired.student', firstName: 'Sam', roles: ['STAFF'] });
});

after(async () => {
  await removeMultiRoleUsers();
  await closeTestServer();
});

const rolesOf = async (userId) => (await prisma.userRole.findMany({ where: { userId }, include: { role: true } })).map((link) => link.role.key).sort();

describe('alumni can never be assigned anew', () => {
  it('not when creating an account', async () => {
    const res = await api('/admin/users', { method: 'POST', token: admin, body: { email: 'new.alumnus@feddrick.edu', password: MULTI_ROLE_PASSWORD, firstName: 'New', lastName: 'Alumnus', roles: ['ALUMNI'] } });
    assert.equal(res.status, 400);
    assert.equal(await prisma.user.count({ where: { email: 'new.alumnus@feddrick.edu' } }), 0);
  });

  it('not by adding a role, nor through a role-list save', async () => {
    assert.equal((await api(`/admin/users/${student.user.id}/roles`, { method: 'POST', token: admin, body: { role: 'ALUMNI' } })).status, 400);
    assert.equal((await api(`/admin/users/${student.user.id}`, { method: 'PATCH', token: admin, body: { roles: ['STAFF', 'ALUMNI'] } })).status, 400);
    assert.deepEqual(await rolesOf(student.user.id), ['STAFF']);
  });

  it('not through the shared grant used by every source (defence in depth)', async () => {
    const { grantRole } = await import('../src/modules/roles/roleAssignments.js');
    await assert.rejects(
      grantRole(prisma, { tenantId: student.user.tenantId, userId: student.user.id, roleKey: 'ALUMNI', source: 'MANUAL' }),
      /no longer offered/,
    );
    assert.deepEqual(await rolesOf(student.user.id), ['STAFF']);
  });

  it('is not offered as an addable role in the access drawer', async () => {
    const access = (await api(`/admin/users/${student.user.id}/access`, { token: admin })).body.data;
    assert.ok(!access.addable.some((option) => option.key === 'ALUMNI'));
  });
});

describe('existing alumni accounts are kept', () => {
  it('saving the editable role list never removes the retired role', async () => {
    const res = await api(`/admin/users/${legacy.user.id}`, { method: 'PATCH', token: admin, body: { roles: ['STAFF'] } });
    assert.equal(res.status, 200);
    assert.deepEqual(await rolesOf(legacy.user.id), ['ALUMNI', 'STAFF']);
  });

  it('the roles page lists it (flagged retired) only while someone holds it; an administrator can still remove it', async () => {
    const listed = (await api('/admin/roles', { token: admin })).body.data.find((role) => role.key === 'ALUMNI');
    assert.equal(listed.retired, true);
    assert.ok(listed.userCount >= 1);
    const removed = await api(`/admin/users/${legacy.user.id}/roles/ALUMNI/remove`, { method: 'POST', token: admin, body: { confirm: true } });
    assert.equal(removed.status, 200);
    assert.deepEqual(await rolesOf(legacy.user.id), ['STAFF']);
    assert.ok(!(await api('/admin/roles', { token: admin })).body.data.some((role) => role.key === 'ALUMNI'), 'no holders left: not listed');
  });
});

describe('alumni is not an audience or an analytics segment', () => {
  it('a new resource cannot target alumni; an existing alumni resource keeps it when edited, and it is never added', async () => {
    const refused = await api('/resources', { method: 'POST', token: admin, body: { title: 'Alumni handbook', audience: 'ALUMNI', content: 'x' } });
    assert.equal(refused.status, 400);
    const made = await api('/resources', { method: 'POST', token: admin, body: { title: 'Staff handbook', audience: 'STAFF', content: 'x' } });
    assert.equal(made.status, 201);
    assert.equal((await api(`/resources/${made.body.data.id}`, { method: 'PATCH', token: admin, body: { audience: 'ALUMNI' } })).status, 400);
    await prisma.portalResource.update({ where: { id: made.body.data.id }, data: { audience: 'ALUMNI' } }); // as an older record
    assert.equal((await api(`/resources/${made.body.data.id}`, { method: 'PATCH', token: admin, body: { audience: 'ALUMNI', title: 'Alumni handbook (kept)' } })).status, 200);
    await prisma.portalResource.delete({ where: { id: made.body.data.id } });
  });

  it('analytics: alumni is not a role filter or a role row', async () => {
    const adminUser = await prisma.user.findFirst({ where: { email: 'admin@edunexus.ai' } });
    const grant = { userId_permission: { userId: adminUser.id, permission: 'analytics.view' } };
    const had = Boolean(await prisma.userPermission.findUnique({ where: grant }));
    if (!had) await prisma.userPermission.create({ data: { tenantId: adminUser.tenantId, userId: adminUser.id, permission: 'analytics.view' } });
    try {
      const token = await login('admin');
      assert.equal((await api('/admin/analytics/overview?range=7d&role=ALUMNI', { token })).status, 400);
      const activity = await api('/admin/analytics/activity?range=7d', { token });
      assert.equal(activity.status, 200);
      assert.ok(!(activity.body.data.roles ?? []).some((row) => row.role === 'ALUMNI'));
    } finally {
      if (!had) await prisma.userPermission.delete({ where: grant });
    }
  });
});
