import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, closeTestServer, login } from './helpers/testEnv.js';

/**
 * Global search (GET /search): records only, in one shape, for the signed-in person, with the server's access rules.
 * Pages and features are matched in the browser from the same navigation the sidebar shows.
 */
let admin;
let student;
let faculty;
let ticket;

before(async () => {
  [admin, student, faculty] = await Promise.all([login('admin'), login('student'), login('faculty')]);
  const created = await api('/support/tickets', { method: 'POST', token: faculty, body: { category: 'IT Access', subject: 'Searchable projector issue', description: 'The projector in room 12 does not turn on.' } });
  ticket = created.body.data;
  const { clearSearchCache } = await import('../src/modules/search/searchService.js');
  clearSearchCache();
});
after(closeTestServer);

const search = async (token, q) => api(`/search?q=${encodeURIComponent(q)}`, { token });
const keys = (res) => res.body.data.groups.map((group) => group.key);

describe('global search: shape and limits', () => {
  it('needs a signed-in person and at least two characters', async () => {
    assert.equal((await api('/search?q=ab')).status, 401);
    assert.equal((await search(admin, 'a')).status, 400);
    assert.equal((await search(admin, 'x'.repeat(81))).status, 400);
  });

  it('returns groups of standard results, each with a destination, never more than five per group', async () => {
    const res = await search(admin, 'admin');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.data.groups) && Array.isArray(res.body.data.unavailable));
    for (const group of res.body.data.groups) {
      assert.ok(group.key && group.label);
      assert.ok(group.results.length >= 1 && group.results.length <= 5);
      for (const result of group.results) {
        assert.ok(result.id && result.type && result.title, JSON.stringify(result));
        assert.match(result.path, /^\/[^/]/, 'an in-portal destination');
      }
    }
  });
});

describe('global search: access rules are enforced by the server', () => {
  it('help desk tickets and user accounts are for administrators only', async () => {
    const asAdmin = await search(admin, ticket.reference);
    const tickets = asAdmin.body.data.groups.find((group) => group.key === 'tickets');
    assert.ok(tickets, 'the administrator finds the ticket');
    assert.equal(tickets.results[0].path, `/admin?ops=support&ticket=${ticket.id}`);
    for (const token of [student, faculty]) {
      const res = await search(token, ticket.reference);
      assert.ok(!keys(res).includes('tickets'));
    }
    const asAdminUsers = await search(admin, 'student@edunexus');
    const users = asAdminUsers.body.data.groups.find((group) => group.key === 'users');
    assert.ok(users?.results.some((row) => /student@edunexus\.ai/.test(row.subtitle)), 'administrators find accounts');
    assert.match(users.results[0].path, /^\/admin\/users\?search=/);
    for (const token of [student, faculty]) assert.ok(!keys(await search(token, 'student@edunexus')).includes('users'));
  });

  it('people are offered exactly to those the directory is open to', async () => {
    for (const token of [student, faculty, admin]) {
      const directory = await api('/campus/directory?search=a', { token });
      const res = await search(token, 'a'.repeat(2));
      assert.equal(res.status, 200);
      if (directory.status === 403) assert.ok(!keys(res).includes('people'), 'no directory access, no people results');
    }
  });

  it('course records are the person\'s own and only for their role', async () => {
    assert.ok(!keys(await search(admin, 'intro')).some((key) => key.includes('courses')), 'administrators have no course group');
    const asStudent = await search(student, 'cs');
    assert.ok(!keys(asStudent).includes('faculty-courses'));
    const asFaculty = await search(faculty, 'cs');
    assert.ok(!keys(asFaculty).includes('student-courses'));
  });

  it('the academic calendar: today is decided in the institution\'s timezone', async () => {
    const res = await api('/sis/calendar/meta', { token: student });
    assert.equal(res.status, 200);
    assert.match(res.body.data.today, /^\d{4}-\d{2}-\d{2}$/);
    const expected = new Intl.DateTimeFormat('en-CA', { timeZone: res.body.data.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    assert.equal(res.body.data.today, expected);
    assert.equal((await api('/sis/calendar/meta')).status, 401);
  });
});

describe('global search: matching', () => {
  it('a word matches the start of a word, not the middle of one', async () => {
    const { matches } = await import('../src/modules/search/searchService.js');
    assert.equal(matches('cs', 'CS 101', 'Introduction to Programming'), true);
    assert.equal(matches('cs', 'PHYS 151', 'University Physics I'), false);
    assert.equal(matches('home addr', 'Request to update home address'), true);
    assert.equal(matches('café', 'Cafe opening hours'), true);
    assert.equal(matches('tck-2026', 'TCK-20261112-9981'), true);
  });
});
