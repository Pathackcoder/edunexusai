import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAssignmentsStore } from '../src/hooks/moodleAssignmentsStore.js';

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

/** A fetcher that counts calls and lets each test decide when (and how) a response arrives. */
function fakeMoodle() {
  const calls = [];
  const fetcher = () => new Promise((resolve, reject) => calls.push({ resolve, reject }));
  return { calls, fetcher };
}
const RESPONSE = { status: 'CONNECTED', assignments: [{ assignmentId: 1, state: 'NOT_SUBMITTED' }] };

describe('Moodle assignments: one shared copy per session', () => {
  it('first visit reads Moodle once and shows the skeleton only until the response arrives', async () => {
    const moodle = fakeMoodle();
    const store = createAssignmentsStore(moodle.fetcher);
    assert.equal(store.view(store.get('u1')).loading, true, 'nothing cached yet');
    const pending = store.ensure('u1');
    store.ensure('u1'); // a second widget mounting while the first read is in flight
    await Promise.resolve();
    assert.equal(moodle.calls.length, 1);
    moodle.calls[0].resolve(RESPONSE);
    await pending;
    const view = store.view(store.get('u1'));
    assert.deepEqual(view.data, RESPONSE);
    assert.equal(view.loading, false);
  });

  it('remounts and route changes (dashboard ↔ assignments page) reuse the copy without another request', async () => {
    const moodle = fakeMoodle();
    const store = createAssignmentsStore(moodle.fetcher);
    const first = store.ensure('u1');
    await Promise.resolve();
    moodle.calls[0].resolve(RESPONSE);
    await first;
    for (let visit = 0; visit < 5; visit += 1) store.ensure('u1');
    await Promise.resolve();
    assert.equal(moodle.calls.length, 1);
    assert.equal(store.view(store.get('u1')).loading, false, 'shown straight away, no skeleton');
  });

  it('a fresh store (what a full reload gives) reads Moodle again; clearing does the same on sign-in/out', async () => {
    const moodle = fakeMoodle();
    const store = createAssignmentsStore(moodle.fetcher);
    const first = store.ensure('u1');
    await Promise.resolve();
    moodle.calls[0].resolve(RESPONSE);
    await first;
    store.clear();
    assert.equal(store.view(store.get('u1')).loading, true);
    store.ensure('u1');
    await Promise.resolve();
    assert.equal(moodle.calls.length, 2);
    assert.equal(createAssignmentsStore(moodle.fetcher).get('u1').data, null, 'a new store starts empty');
  });

  it('keys the copy by user, and drops a response that lands after the cache was cleared', async () => {
    const moodle = fakeMoodle();
    const store = createAssignmentsStore(moodle.fetcher);
    const late = store.ensure('u1');
    await Promise.resolve();
    store.clear(); // sign-out while the read is in flight
    moodle.calls[0].resolve(RESPONSE);
    await late;
    assert.equal(store.get('u1').data, null);
    assert.equal(store.get('u2').data, null);
  });

  it('a failed read is an error with a retry, never an empty list', async () => {
    const moodle = fakeMoodle();
    const store = createAssignmentsStore(moodle.fetcher);
    const failing = store.ensure('u1');
    await Promise.resolve();
    moodle.calls[0].reject(Object.assign(new Error('Moodle is unavailable'), { status: 502 }));
    await failing;
    let view = store.view(store.get('u1'));
    assert.equal(view.error?.message, 'Moodle is unavailable');
    assert.equal(view.data, null);
    assert.equal(view.loading, false);

    const retry = store.load('u1');
    assert.equal(store.view(store.get('u1')).loading, true, 'retry shows the skeleton again, not the error');
    await Promise.resolve();
    moodle.calls[1].resolve(RESPONSE);
    await retry;
    view = store.view(store.get('u1'));
    assert.equal(view.error, null);
    assert.deepEqual(view.data, RESPONSE);
  });

  it('a screen opened after a failure tries again', async () => {
    const moodle = fakeMoodle();
    const store = createAssignmentsStore(moodle.fetcher);
    const failing = store.ensure('u1');
    await Promise.resolve();
    moodle.calls[0].reject(new Error('down'));
    await failing;
    store.ensure('u1');
    await Promise.resolve();
    assert.equal(moodle.calls.length, 2);
  });

  it('an explicit refresh keeps the assignments on screen and only flags refreshing', async () => {
    const moodle = fakeMoodle();
    const store = createAssignmentsStore(moodle.fetcher);
    const first = store.ensure('u1');
    await Promise.resolve();
    moodle.calls[0].resolve(RESPONSE);
    await first;

    const refresh = store.load('u1');
    let view = store.view(store.get('u1'));
    assert.equal(view.loading, false);
    assert.equal(view.refreshing, true);
    assert.deepEqual(view.data, RESPONSE);
    await Promise.resolve();
    moodle.calls[1].reject(new Error('blip'));
    await refresh;
    view = store.view(store.get('u1'));
    assert.deepEqual(view.data, RESPONSE, 'a failed refresh keeps the last good copy');
    assert.equal(view.error, null);
    assert.equal(view.refreshError?.message, 'blip');
  });

  describe('Moodle briefly unreachable (the API answers 200 with status UNAVAILABLE)', () => {
    const DOWN = { status: 'UNAVAILABLE', message: 'Moodle is not responding right now.', courses: [] };
    /** A store whose reads return the given answers in order. */
    const scripted = (...answers) => {
      const state = { requests: 0 };
      return { state, store: createAssignmentsStore(async () => answers[Math.min(state.requests++, answers.length - 1)]) };
    };

    it('shows the notice, and the next screen asks Moodle again instead of reusing the outage', async () => {
      const { state, store } = scripted(DOWN, RESPONSE);
      await store.ensure('u1');
      assert.equal(store.view(store.get('u1')).data.status, 'UNAVAILABLE', 'the outage is still shown, not hidden');
      await store.ensure('u1');
      assert.equal(state.requests, 2);
      assert.deepEqual(store.view(store.get('u1')).data, RESPONSE);
      await store.ensure('u1');
      assert.equal(state.requests, 2, 'recovered: back to one shared copy');
    });

    it('never replaces assignments that already loaded', async () => {
      const { store } = scripted(RESPONSE, DOWN);
      await store.ensure('u1');
      await store.load('u1');
      const view = store.view(store.get('u1'));
      assert.deepEqual(view.data, RESPONSE);
      assert.equal(view.refreshError?.message, DOWN.message);
    });

    it('retries by itself with growing gaps, and stops once Moodle answers', async () => {
      const { store } = scripted(DOWN, DOWN, DOWN, DOWN, DOWN, DOWN, RESPONSE);
      const delays = [];
      assert.equal(store.retryDelay(store.get('u1')), null, 'nothing to retry before the first read');
      for (let i = 0; i < 6; i += 1) {
        await store.load('u1');
        delays.push(store.retryDelay(store.get('u1')) / 1000);
      }
      assert.deepEqual(delays, [15, 30, 60, 120, 240, 300]);
      const pending = store.load('u1');
      assert.equal(store.retryDelay(store.get('u1')), null, 'not while a read is in flight');
      await pending;
      assert.equal(store.retryDelay(store.get('u1')), null);
    });

    it('other states (not linked, not configured) are answers, not outages: no retry', async () => {
      const { state, store } = scripted({ status: 'NOT_LINKED', courses: [], assignments: [] });
      await store.ensure('u1');
      await store.ensure('u1');
      assert.equal(state.requests, 1);
      assert.equal(store.retryDelay(store.get('u1')), null);
    });

    it('the hook schedules that retry and cancels it on unmount', () => {
      const src = read('hooks/useMoodleAssignments.js');
      assert.match(src, /store\.retryDelay\(entry\)/);
      assert.match(src, /clearTimeout\(timer\)/);
    });
  });

  it('notifies subscribers when a read starts and settles', async () => {
    const moodle = fakeMoodle();
    const store = createAssignmentsStore(moodle.fetcher);
    let notified = 0;
    const off = store.subscribe(() => { notified += 1; });
    const pending = store.ensure('u1');
    await Promise.resolve();
    moodle.calls[0].resolve(RESPONSE);
    await pending;
    off();
    assert.equal(notified, 2);
  });
});

describe('Moodle assignments: every screen uses the shared hook', () => {
  const SCREENS = [
    'pages/dashboard/StudentDashboard.jsx',
    'pages/dashboard/OverviewDashboard.jsx',
    'pages/academics/AssignmentsPage.jsx',
    'pages/AcademicsPage.jsx',
    'pages/academics/CourseSchedulePage.jsx',
    'pages/academics/InsightsPage.jsx',
  ];
  for (const file of SCREENS) {
    it(file, () => {
      const src = read(file);
      assert.match(src, /useMoodleAssignments\(/);
      assert.doesNotMatch(src, /lmsApi\.myMoodleAssignments/, 'no per-screen request for the same data');
    });
  }

  it('the cache is cleared whenever the signed-in identity may change, and never persisted', () => {
    const auth = read('context/AuthContext.jsx');
    assert.equal((auth.match(/clearMoodleAssignments\(\)/g) ?? []).length >= 3, true, 'cleared on login, logout and session expiry');
    const store = read('hooks/moodleAssignmentsStore.js') + read('hooks/useMoodleAssignments.js');
    assert.doesNotMatch(store, /localStorage\.|sessionStorage\.|indexedDB/);
  });

  it('the dashboard widget has its own loading, error and refreshing states', () => {
    const src = read('pages/dashboard/StudentDashboard.jsx');
    assert.match(src, /moodleWork\.loading \? \(\s*<AssignmentCardsSkeleton \/>/);
    assert.match(src, /<ErrorPanel compact error=\{moodleWork\.error\} onRetry=\{moodleWork\.refetch\} \/>/);
    assert.match(src, /moodleWork\.refreshing &&/);
  });

  it('the widget wrapper passes the card body’s flex space to FitList (otherwise every card collapses into "+N more")', () => {
    const src = read('pages/dashboard/StudentDashboard.jsx');
    const wrapper = src.match(/<FadeIn sx=\{\{ position: 'relative'[^}]*\}\}>/)?.[0];
    assert.ok(wrapper, 'assignments wrapper found');
    for (const rule of [/flex: '1 1 auto'/, /minHeight: 0/, /display: 'flex'/, /flexDirection: 'column'/]) assert.match(wrapper, rule);
  });
});

describe('Dashboard Upcoming assignments: what the widget lists', async () => {
  const { UPCOMING_ASSIGNMENTS_MAX, upcomingAssignments } = await import('../src/pages/dashboard/upcomingAssignments.js');
  const DAY = 24 * 60 * 60 * 1000;
  const at = (days) => new Date(Date.now() + days * DAY).toISOString();
  const open = (id, days, state = 'NOT_SUBMITTED') => ({ assignmentId: id, state, dueDate: at(days) });
  // FitList's cap: the first `max` items are candidates, everything beyond is counted in "+N more".
  const capped = (items) => ({ shown: Math.min(items.length, UPCOMING_ASSIGNMENTS_MAX), more: Math.max(0, items.length - UPCOMING_ASSIGNMENTS_MAX) });

  it('lists work due later than seven days (the old window hid it)', () => {
    const list = upcomingAssignments([open(1, -3), open(2, -3), open(3, 25)]);
    assert.deepEqual(list.map((a) => a.assignmentId), [1, 2, 3]);
    assert.deepEqual(capped(list), { shown: 3, more: 0 });
  });

  for (const [count, shown, more] of [[0, 0, 0], [1, 1, 0], [2, 2, 0], [3, 3, 0], [4, 4, 0], [5, 4, 1], [7, 4, 3]]) {
    it(`${count} open assignment(s): up to ${shown} shown, +${more} more`, () => {
      const list = upcomingAssignments(Array.from({ length: count }, (_, i) => open(i + 1, i * 10)));
      assert.equal(list.length, count, 'never trimmed here, so "+N more" stays exact');
      assert.deepEqual(capped(list), { shown, more });
    });
  }

  it('keeps only work still to submit with a due date, soonest (overdue) first', () => {
    const list = upcomingAssignments([
      open(1, 20),
      open(2, -2, 'DRAFT'),
      open(3, 5, 'SUBMITTED'),
      open(4, 1, 'GRADED'),
      { assignmentId: 5, state: 'NOT_SUBMITTED', dueDate: null },
      open(6, 3),
    ]);
    assert.deepEqual(list.map((a) => a.assignmentId), [2, 6, 1]);
    assert.deepEqual(upcomingAssignments(), []);
  });

  it('the widget caps the list at the shared maximum of 4', () => {
    assert.equal(UPCOMING_ASSIGNMENTS_MAX, 4);
    const src = read('pages/dashboard/StudentDashboard.jsx');
    assert.match(src, /items=\{pendingAssignments\}\s*max=\{UPCOMING_ASSIGNMENTS_MAX\}/);
    assert.doesNotMatch(src, /getTime\(\) < weekAhead\)\s*\n?\s*\.map/, 'no seven-day filter on the list itself');
  });
});
