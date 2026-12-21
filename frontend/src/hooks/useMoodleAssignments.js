import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { lmsApi } from '../services/api/lmsApi';
import { useAuth } from '../context/AuthContext';
import { createAssignmentsStore } from './moodleAssignmentsStore';

/**
 * The signed-in student's Moodle assignments (GET /lms/me/moodle/assignments), one shared copy per browser session.
 *
 * The dashboard widget, Assignments & Deadlines, Academic Overview, Course Schedule, Insights and the Overview all
 * read the same dataset, so Moodle is asked once and every later screen renders from memory straight away. Route
 * changes and remounts reuse the copy; a full reload (F5 / Ctrl+R) starts with an empty store and reads Moodle afresh.
 * Each screen derives its own subset (the dashboard: open work due in the next seven days) from the full response.
 *
 * Result: { data, loading, refreshing, error, refreshError, refetch }, where `data` is the API response unchanged
 * ({ status, assignments, unavailable, ... }). `refetch()` keeps the current assignments on screen while it runs.
 */
const store = createAssignmentsStore(() => lmsApi.myMoodleAssignments());

/** Forget cached assignments (sign-in, sign-out, View-As changes). */
export const clearMoodleAssignments = store.clear;

export function useMoodleAssignments({ enabled = true } = {}) {
  const { user } = useAuth();
  const userId = enabled ? user?.id ?? null : null;
  const entry = useSyncExternalStore(store.subscribe, () => store.get(userId));

  useEffect(() => {
    store.ensure(userId);
  }, [userId]);

  // After "Moodle is not responding", ask again by itself. Several widgets may do this at once: load() shares one request.
  useEffect(() => {
    const delay = store.retryDelay(entry);
    if (!userId || delay === null) return undefined;
    const timer = setTimeout(() => store.load(userId), delay);
    return () => clearTimeout(timer);
  }, [userId, entry]);

  const refetch = useCallback(() => (userId ? store.load(userId) : Promise.resolve(null)), [userId]);

  return { ...store.view(entry, Boolean(userId)), refetch };
}
