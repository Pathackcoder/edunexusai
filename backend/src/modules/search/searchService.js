import { prisma } from '../../db/prisma.js';
import { logger } from '../../utils/logger.js';
import * as sis from '../sis/sisService.js';
import { listAnnouncements } from '../academics/academicsService.js';
import { listMyCourses } from '../faculty/facultyService.js';
import * as teaching from '../faculty/teachingService.js';
import { listUsers } from '../admin/adminService.js';
import { adminListTickets } from '../workflows/ticketService.js';
import { assertDirectoryAccess } from '../campus/campusDirectoryService.js';

/**
 * Global search: the records behind the header search box, in one standard shape, for the signed-in person only.
 *
 * Every source is the same authorised read the destination page uses, run as the signed-in person (req.auth), and is
 * included only for the roles that may open that page: a student never gets another person's records, administrative
 * records are for administrators, and the People directory follows the Campus Directory's own audience rule
 * (members, or a student entitled to it). The portal's pages and features are matched in the browser from the
 * same navigation the sidebar shows, so this endpoint returns records only.
 *
 * Result: { id, type, title, subtitle, path }. Database reads are filtered and limited in the query; lists that come
 * from the connected systems (CampusCore, Moodle) are kept for a minute per person, so typing does not re-read them.
 */

export const PER_GROUP = 5;
const CACHE_MS = 60_000;
const CACHE_MAX = 500;
const cache = new Map();

/** A connected system's list for this person, read at most once a minute. */
async function cached(auth, key, load) {
  const id = `${auth.tenantId}:${auth.userId}:${auth.roles.join(',')}:${key}`;
  const hit = cache.get(id);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await load();
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(id, { value, expires: Date.now() + CACHE_MS });
  return value;
}
export const clearSearchCache = () => cache.clear();

const fold = (value) => String(value ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
/**
 * Every word of the query starts a word of the record's text ("cs" finds "CS 101", not "Physics"; "home addr" finds
 * "home address").
 */
export const matches = (query, ...fields) => {
  const tokens = fold(fields.filter(Boolean).join(' ')).split(/[^a-z0-9]+/).filter(Boolean);
  const joined = ` ${tokens.join(' ')}`;
  return words(query).every((word) => {
    const parts = word.split(/[^a-z0-9]+/).filter(Boolean);
    return parts.length > 0 && joined.includes(` ${parts.join(' ')}`);
  });
};
function words(query) {
  return fold(query).split(/\s+/).filter(Boolean);
}
const todayIso = () => new Date().toISOString().slice(0, 10);
const formatDay = (iso) => new Date(`${String(iso).slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/* ----- sources: each returns results, or throws (reported as unavailable, never as an empty answer) ----- */

/** People directory (the same visible profiles as People Search), only for those the directory is open to. */
async function people(auth, q) {
  try {
    await assertDirectoryAccess(auth);
  } catch {
    return null; // not offered to this person: no group at all
  }
  const terms = words(q);
  const rows = await prisma.directoryProfile.findMany({
    where: {
      tenantId: auth.tenantId,
      isVisible: true,
      AND: terms.map((term) => ({
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { department: { contains: term, mode: 'insensitive' } },
          { role: { contains: term, mode: 'insensitive' } },
          { program: { contains: term, mode: 'insensitive' } },
        ],
      })),
    },
    select: { id: true, name: true, role: true, department: true, program: true, type: true },
    orderBy: [{ name: 'asc' }],
    take: PER_GROUP * 5,
  });
  return rows.filter((row) => matches(q, row.name, row.role, row.department, row.program)).slice(0, PER_GROUP).map((row) => ({
    id: `person:${row.id}`, type: 'person', title: row.name, subtitle: [row.role, row.department].filter(Boolean).join(' · '),
    badge: row.type, path: `/campus/people?q=${encodeURIComponent(row.name)}`,
  }));
}

/** The institution's academic calendar (CampusCore), open to every signed-in person of the institution. */
async function events(auth, q) {
  const items = await cached(auth, 'calendar', () => sis.calendar(auth));
  return (Array.isArray(items) ? items : [])
    .map((event) => ({ ...event, startDate: event.startDate ?? event.date }))
    .filter((event) => event.startDate)
    .filter((event) => matches(q, event.title, event.description, event.category))
    // Upcoming and current dates first (soonest first), then past ones (most recent first).
    .sort((a, b) => {
      const today = todayIso();
      const aPast = String(a.endDate ?? a.startDate).slice(0, 10) < today;
      const bPast = String(b.endDate ?? b.startDate).slice(0, 10) < today;
      if (aPast !== bPast) return aPast ? 1 : -1;
      return aPast ? String(b.startDate).localeCompare(String(a.startDate)) : String(a.startDate).localeCompare(String(b.startDate));
    })
    .slice(0, PER_GROUP)
    .map((event) => ({
      id: `event:${event.id}`, type: 'event', title: event.title,
      subtitle: event.endDate && event.endDate !== event.startDate ? `${formatDay(event.startDate)} – ${formatDay(event.endDate)}` : formatDay(event.startDate),
      path: `/academics/calendar?date=${String(event.startDate).slice(0, 10)}&event=${encodeURIComponent(event.id)}`,
    }));
}

/** A student's own courses (CampusCore record): current ones open the schedule, earlier ones the grades. */
async function studentCourses(auth, q) {
  const courses = await cached(auth, 'student-courses', () => sis.studentCourses(auth));
  const seen = new Set();
  return (courses ?? [])
    .filter((course) => matches(q, course.code, course.title))
    .sort((a, b) => Number(b.inProgress) - Number(a.inProgress) || String(b.term).localeCompare(String(a.term)))
    .filter((course) => (seen.has(course.code) ? false : seen.add(course.code)))
    .slice(0, PER_GROUP)
    .map((course) => ({
      id: `course:${course.code}:${course.term}`, type: 'course', title: `${course.code}: ${course.title}`,
      subtitle: `${course.term}${course.inProgress ? ' · In progress' : course.grade ? ` · Grade ${course.grade}` : ''}`,
      path: course.inProgress ? '/academics/schedule' : '/academics/grades',
    }));
}

/** A student's course announcements (the Announcements page's own read). */
async function studentAnnouncements(auth, q) {
  const items = await cached(auth, 'student-announcements', () => listAnnouncements(auth.tenantId, { userId: auth.userId, studentProfileId: auth.studentProfileId, auth }));
  return (items ?? [])
    .filter((item) => matches(q, item.title, item.courseCode, item.courseName, item.author))
    .slice(0, PER_GROUP)
    .map((item) => ({
      id: `announcement:${item.id}`, type: 'announcement', title: item.title,
      subtitle: [item.courseCode, item.date ?? item.postedAt].filter(Boolean).join(' · '),
      path: `/academics/announcements?announcement=${encodeURIComponent(item.id)}`,
    }));
}

/**
 * The courses a faculty member teaches: their CampusCore sections (the Teaching Schedule page's read) and the local
 * course records (the My Courses page's read).
 */
async function facultyCourses(auth, q) {
  const [teachingRead, local] = await Promise.all([
    sis.sisConfigured() ? cached(auth, 'faculty-teaching', () => sis.facultyTeaching(auth)) : null,
    listMyCourses(auth.tenantId, auth.userId),
  ]);
  const sections = teachingRead?.state === 'OK' && teachingRead.sections?.state === 'OK' ? teachingRead.sections.data ?? [] : [];
  // One result per course (its sections and terms summarised), the most recent term first.
  const byCourse = new Map();
  for (const section of sections.filter((row) => matches(q, row.courseCode, row.courseTitle))) {
    const entry = byCourse.get(section.courseCode) ?? { section, terms: new Set(), count: 0 };
    entry.terms.add(section.termCode);
    entry.count += 1;
    if (String(section.termCode) > String(entry.section.termCode)) entry.section = section;
    byCourse.set(section.courseCode, entry);
  }
  const fromSis = [...byCourse.values()]
    .sort((a, b) => String(b.section.termCode).localeCompare(String(a.section.termCode)) || String(a.section.courseCode).localeCompare(String(b.section.courseCode)))
    .map(({ section, terms, count }) => ({
      id: `teaching:${section.courseCode}`, type: 'course',
      title: `${section.courseCode}: ${section.courseTitle}`,
      subtitle: `${count} ${count === 1 ? 'section' : 'sections'} · ${[...terms].sort().reverse().join(', ')}`,
      path: '/faculty/schedule',
    }));
  const fromLocal = local
    .filter((course) => matches(q, course.code, course.name, course.term))
    .map((course) => ({
      id: `course:${course.id}`, type: 'course', title: `${course.code}: ${course.name}`,
      subtitle: [course.term, `${course.enrolledCount} enrolled`].filter(Boolean).join(' · '),
      path: `/faculty/courses/${encodeURIComponent(course.id)}`,
    }));
  return [...fromSis, ...fromLocal].slice(0, PER_GROUP);
}

/** Class announcements on a faculty member's sections (the faculty Announcements page's own read). */
async function facultyAnnouncements(auth, q) {
  const result = await cached(auth, 'faculty-announcements', async () => {
    const read = await teaching.myAnnouncements(auth, { teaching: await teaching.teachingSections(auth, { withPublishing: false }) });
    return read.items ?? [];
  });
  return result
    .filter((item) => matches(q, item.title, item.section?.courseCode, item.section?.courseTitle, item.section?.label))
    .slice(0, PER_GROUP)
    .map((item) => ({
      id: `announcement:${item.id}`, type: 'announcement', title: item.title,
      subtitle: [item.section?.label, item.publishedAt ? formatDay(item.publishedAt) : null].filter(Boolean).join(' · '),
      path: '/faculty/announcements',
    }));
}

/** Accounts (administrators): the Users page, filtered to the person. */
async function users(auth, q) {
  const rows = await listUsers(auth.tenantId, { search: words(q)[0] ?? q, limit: 25 });
  return rows
    .filter((user) => matches(q, user.firstName, user.lastName, user.email))
    .slice(0, PER_GROUP)
    .map((user) => ({
      id: `user:${user.id}`, type: 'user', title: `${user.firstName} ${user.lastName}`,
      subtitle: [user.email, (user.roles ?? []).map((role) => role.charAt(0) + role.slice(1).toLowerCase()).join(', ')].filter(Boolean).join(' · '),
      path: `/admin/users?search=${encodeURIComponent(user.email)}`,
    }));
}

/** Help desk tickets (administrators): opens the ticket in the help desk queue. */
async function tickets(auth, q) {
  const { tickets: rows } = await adminListTickets(auth, { status: 'ALL', search: q });
  return rows.slice(0, PER_GROUP).map((ticket) => ({
    id: `ticket:${ticket.id}`, type: 'ticket', title: `${ticket.reference}: ${ticket.subject}`,
    subtitle: [ticket.requester?.name, ticket.statusLabel].filter(Boolean).join(' · '),
    path: `/admin?ops=support&ticket=${encodeURIComponent(ticket.id)}`,
  }));
}

/** The groups this person may search, in display order. */
function sourcesFor(auth) {
  const roles = auth.roles ?? [];
  const isStudent = roles.includes('STUDENT') && Boolean(auth.studentProfileId);
  const isFaculty = roles.includes('FACULTY');
  const isAdmin = roles.includes('ADMIN');
  return [
    { key: 'people', label: 'People', run: people },
    isAdmin && { key: 'users', label: 'User accounts', run: users },
    isStudent && { key: 'student-courses', label: 'My courses', run: studentCourses },
    isFaculty && { key: 'faculty-courses', label: 'Courses I teach', run: facultyCourses },
    isStudent && { key: 'student-announcements', label: 'Announcements', run: studentAnnouncements },
    isFaculty && { key: 'faculty-announcements', label: isStudent ? 'Announcements I posted' : 'Announcements', run: facultyAnnouncements },
    { key: 'events', label: 'Academic calendar', run: events, needsSis: true },
    isAdmin && { key: 'tickets', label: 'Help desk tickets', run: tickets },
  ].filter(Boolean);
}

export async function globalSearch(auth, { q }) {
  const query = String(q ?? '').trim();
  const sources = sourcesFor(auth).filter((source) => !source.needsSis || sis.sisConfigured());
  const settled = await Promise.all(sources.map(async (source) => {
    try {
      return { source, results: await source.run(auth, query) };
    } catch (error) {
      logger.warn({ err: error?.message, source: source.key }, 'global search source unavailable');
      return { source, error: true };
    }
  }));
  return {
    query,
    groups: settled.filter((row) => row.results?.length).map(({ source, results }) => ({ key: source.key, label: source.label, results })),
    unavailable: settled.filter((row) => row.error).map(({ source }) => ({ key: source.key, label: source.label })),
  };
}
