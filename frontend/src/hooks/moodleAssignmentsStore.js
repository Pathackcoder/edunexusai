/**
 * In-memory store behind useMoodleAssignments: one copy of each user's Moodle assignments per browser session.
 *
 * Plain JavaScript (no React) so the caching rules can be tested on their own. The copy lives in module memory on
 * purpose: it survives route changes but not a full reload, and nothing is written to browser storage.
 *
 *   const store = createAssignmentsStore(() => lmsApi.myMoodleAssignments());
 *   store.ensure(userId);            // reads only if there is no copy yet, or the last read failed with nothing loaded
 *   store.load(userId);              // explicit refresh; the current copy stays readable meanwhile
 *   store.view(store.get(userId));   // { data, loading, refreshing, error, refreshError }
 */
const EMPTY = Object.freeze({ data: null, error: null, promise: null });

export function createAssignmentsStore(fetcher) {
  // Keyed by portal user id, so one person's assignments can never be shown to another signed-in user.
  const cache = new Map(); // userId -> { data, error, promise }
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
          settle(promise, { data, error: null, promise: null });
          return data;
        },
        (error) => {
          // A failed refresh keeps the assignments already on screen.
          settle(promise, { data: current.data, error, promise: null });
          return null;
        },
      );
    cache.set(userId, { ...current, promise });
    emit();
    return promise;
  }

  /** Mounting again is not a reason to ask Moodle again; only a missing copy or an earlier failure is. */
  function ensure(userId) {
    if (!userId) return null;
    const hit = cache.get(userId);
    if (!hit || (!hit.data && hit.error && !hit.promise)) return load(userId);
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

  return { get, load, ensure, clear, subscribe, view };
}
