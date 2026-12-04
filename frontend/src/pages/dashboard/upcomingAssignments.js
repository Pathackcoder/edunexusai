/**
 * The student dashboard's Upcoming assignments: every Moodle assignment still to submit that has a due date, soonest
 * (overdue) first. The widget's FitList caps how many show and links the rest as "+N more"; this list is not trimmed,
 * so that count stays exact.
 */
export const UPCOMING_ASSIGNMENTS_MAX = 4;

const OPEN_STATES = ['NOT_SUBMITTED', 'DRAFT'];

export function upcomingAssignments(assignments = []) {
  return assignments
    .filter((a) => OPEN_STATES.includes(a.state) && a.dueDate)
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
}
