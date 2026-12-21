/**
 * In-memory store behind useMoodleAssignments: one copy of each user's Moodle assignments per browser session.
 *
 * Plain JavaScript (no React) so the caching rules can be tested on their own. The copy lives in module memory on
 * purpose: it survives route changes but not a full reload, and nothing is written to browser storage.
 *
 *   const store = createAssignmentsStore(() => lmsApi.myMoodleAssignments());
 *   store.ensure(userId);            // reads only if there is no copy yet, or the last read could not reach Moodle
 *   store.load(userId);              // explicit refresh; the current copy stays readable meanwhile
 *   store.view(store.get(userId));   // { data, loading, refreshing, error, refreshError }
 *
 * When Moodle cannot be reached the API still answers 200, with { status: 'UNAVAILABLE' }. That is a failed read, not a
 * copy: it is shown (the notice) only while there is nothing better, never replaces loaded assignments, and is retried
 * by the next screen and by `retryDelay`, so a short outage clears by itself.
 */
const EMPTY = Object.freeze({ data: null, error: null, promise: null, failures: 0 });
const RETRY_FIRST_MS = 15 * 1000;
const RETRY_MAX_MS = 5 * 60 * 1000;
const isUnavailable = (data) => data?.status === 'UNAVAILABLE';

export function createAssignmentsStore(fetcher) {
  // Keyed by portal user id, so one person's assignments can never be shown to another signed-in user.
  const cache = new Map(); // userId -> { data, error, promise, failures } (failures: UNAVAILABLE answers in a row)
  const listeners = new Set();
  const emit = () => listeners.forEach((listener) => listener());

  const get = (userId) => (userId ? cache.get(userId) ?? EMPTY : EMPTY);

  function load(userId) {
    const current = get(userId);
    if (current.promise) return current.promise;
    // A response that lands after a sign-out or account switch (the entry was cleared or replaced) is dropped.
    const settle = (promise, next) => {
      if (cache.get(userId)?.promise !== promise) return;
      cache.set(userId, next);
      emit();
    };
    const promise = Promise.resolve()
      .then(fetcher)
      .then(
        (data) => {
          if (isUnavailable(data)) {
            const keep = current.data && !isUnavailable(current.data);
            settle(promise, { data: keep ? current.data : data, error: keep ? new Error(data.message ?? 'Moodle is unavailable') : null, promise: null, failures: current.failures + 1 });
          } else {
            settle(promise, { data, error: null, promise: null, failures: 0 });
          }
          return data;
        },
        (error) => {
          // A failed refresh keeps the assignments already on screen.
          settle(promise, { data: current.data, error, promise: null, failures: current.failures });
          return null;
        },
      );
    cache.set(userId, { ...current, promise });
    emit();
    return promise;
  }

  /** How long to wait before asking Moodle again by itself (15 s, doubling to 5 min), or null when there is no need. */
  function retryDelay({ failures, promise }) {
    return failures && !promise ? Math.min(RETRY_FIRST_MS * 2 ** (failures - 1), RETRY_MAX_MS) : null;
  }

  /** Mounting again is not a reason to ask Moodle again; only a missing copy or an earlier failure is. */
  function ensure(userId) {
    if (!userId) return null;
    const hit = cache.get(userId);
    if (!hit || (!hit.promise && (isUnavailable(hit.data) || (!hit.data && hit.error)))) return load(userId);
    return hit.promise ?? Promise.resolve(hit.data);
  }

  function clear() {
    cache.clear();
    emit();
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /** What a screen renders: `loading` only while there is nothing to show yet, `refreshing` while a copy is shown. */
  function view(entry, active = true) {
    const { data, error, promise } = entry;
    return {
      data,
      loading: active && !data && (!error || Boolean(promise)),
      refreshing: Boolean(data && promise),
      error: data || promise ? null : error,
      refreshError: data ? error : null,
    };
  }

  return { get, load, ensure, clear, subscribe, view, retryDelay };
}
