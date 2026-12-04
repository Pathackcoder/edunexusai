import { prisma } from '../../db/prisma.js';
import { resolveContextEntitlements } from '../entitlements/entitlementService.js';
import * as academics from '../academics/academicsService.js';
import * as finance from '../finance/financeService.js';
import * as financialAid from '../financialAid/financialAidService.js';
import * as notifications from '../notifications/notificationService.js';
import * as campus from '../campus/campusService.js';
import { toNumber } from '../../utils/format.js';
import * as planning from '../planning/planningService.js';
import * as sis from '../sis/sisService.js';
import * as teaching from '../faculty/teachingService.js';
import { listMyRequests } from '../workflows/requestService.js';
import { listMyTickets } from '../workflows/ticketService.js';
import { listMyAppointments } from '../success/advisingService.js';
import { getAchievements } from '../career/achievementService.js';
import { listOpportunities } from '../career/careerService.js';
import { getLayout } from './layoutService.js';
import { logger } from '../../utils/logger.js';

/**
 * Dashboard aggregation.
 *
 * One request returns everything the dashboard needs, and only the widgets the caller is
 * entitled to. The frontend renders `widgets` in the order given and looks each panel up
 * by key — it does not decide for itself what a persona or a tier may see.
 *
 * Each panel is loaded independently and a failing panel degrades to an error marker
 * instead of taking the whole dashboard down with it.
 */

async function settle(key, loader) {
  try {
    return { key, status: 'ok', data: await loader() };
  } catch (error) {
    logger.warn(`Dashboard panel failed: ${key}`, { message: error.message });
    return {
      key,
      status: 'error',
      error: { code: error.code ?? 'INTERNAL_ERROR', message: error.message },
      data: null,
    };
  }
}

export async function getStudentDashboard(sessionAuth) {
  const { tenantId, userId, studentProfileId, tierId, roles } = sessionAuth;
  // Student context only: a person who also teaches gets no faculty widgets here.
  const entitlements = await resolveContextEntitlements({ tenantId, context: 'student', tierId });
  const permitted = new Set(entitlements.widgets);
  // The student's own presentation choice: hidden widgets are not loaded (hiding never grants or revokes anything).
  const layout = await getLayout({ userId }, 'student');
  const hidden = new Set(layout.hidden.filter((key) => permitted.has(key)));

  const profile = await prisma.studentProfile.findFirst({
    where: { tenantId, id: studentProfileId },
    include: { user: true },
  });

  const wanted = [];
  const add = (key, loader) => {
    if (permitted.has(key) && !hidden.has(key)) wanted.push(settle(key, loader));
  };

  // SIS-owned panels (schedule, GPA/credits/standing, calendar, degree progress) read CampusCore
  // through sisService, never the deprecated local academic tables. One snapshot per request.
  let snapshot = null;
  const sisAcademic = () => (snapshot ??= sis.academicSnapshot(sessionAuth));

  // Today's classes come from /sis/me/overview in the browser; this panel only names the day.
  add('dashboard.schedule', async () => {
    // The institution's day, not the server's: meeting times are institution-local.
    const timeZone = (await sis.timezone()) ?? undefined;
    const now = new Date();
    return { source: 'campuscore', timezone: timeZone ?? null, dayName: now.toLocaleDateString('en-US', { weekday: 'long', timeZone }), date: now.toLocaleDateString('en-CA', { timeZone }) };
  });
  add('dashboard.progress', sisAcademic);
  add('dashboard.tuition', () => finance.getStudentFinance(sessionAuth));
  add('dashboard.assignments', () => academics.listAssignments(tenantId, studentProfileId));
  add('dashboard.financial_aid', () => financialAid.getFinancialAid(tenantId, studentProfileId, { userId }));
  add('dashboard.announcements', () => academics.listAnnouncements(tenantId, { userId, studentProfileId, auth: sessionAuth }));
  add('dashboard.notifications', () => notifications.listNotifications(tenantId, userId));
  add('dashboard.library', () => campus.getLibrary(tenantId, studentProfileId));
  add('dashboard.calendar', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const events = await sis.calendar(sessionAuth, { from: today });
    return events.slice(0, 12).map((event) => ({ id: event.id, title: event.title, date: event.startDate, endDate: event.endDate ?? null, category: event.category, location: null, isImportant: event.category === 'DEADLINE', source: 'campuscore' }));
  });

  // Advanced-feature panels. Each one is a summary of a full page.
  const auth = { tenantId, userId, studentProfileId, roles, firstName: profile?.user?.firstName };
  // CampusCore's API has no degree-audit endpoint, so this is credits against the program's
  // required credits, with no requirement categories. Not linked or unavailable says so.
  add('dashboard.degree_progress', async () => {
    const a = await sisAcademic();
    if (a.state !== 'OK') return { source: 'campuscore', state: a.state, message: a.message ?? null };
    const required = a.requiredCredits ?? null;
    const completed = a.creditsEarned ?? 0;
    const inProgress = a.creditsInProgress ?? 0;
    const pct = (value) => (required ? Math.min(100, Math.round((value / required) * 100)) : null);
    return {
      source: 'campuscore',
      state: 'OK',
      program: a.program?.name ?? null,
      totalRequired: required,
      completedCredits: completed,
      inProgressCredits: inProgress,
      remainingCredits: required ? Math.max(0, required - completed) : null,
      percentComplete: pct(completed),
      projectedPercent: pct(completed + inProgress),
      categories: [],
    };
  });
  add('dashboard.requests', async () => {
    const [requests, tickets] = await Promise.all([listMyRequests(auth), listMyTickets(auth)]);
    return {
      summary: requests.summary,
      recent: requests.requests.slice(0, 3).map((row) => ({ id: row.id, reference: row.reference, title: row.title, status: row.status, statusLabel: row.statusLabel, updatedAt: row.updatedAt })),
      openTickets: tickets.tickets.filter((ticket) => ticket.isOpen).length,
      awaitingReply: tickets.tickets.filter((ticket) => ticket.status === 'AWAITING_USER').length,
    };
  });
  add('dashboard.advising', async () => (await listMyAppointments(auth)).upcoming.slice(0, 2));
  add('dashboard.achievements', async () => {
    const result = await getAchievements(auth);
    return { points: result.points, level: result.level, earned: result.earned, total: result.total, recent: result.badges.filter((badge) => badge.earned).slice(-3), next: result.nextMilestones[0] ?? null };
  });
  add('dashboard.learning_path', async () => {
    const { paths } = await planning.getLearningPaths(tenantId, studentProfileId, sessionAuth);
    const path = paths.find((item) => item.isActive) ?? paths.find((item) => item.recommended) ?? null;
    return path
      ? { id: path.id, title: path.title, isActive: path.isActive, progress: path.progress, currentStage: path.currentStage, completedSteps: path.completedSteps, totalSteps: path.totalSteps, nextStep: path.steps.find((step) => step.status !== 'COMPLETED') ?? null }
      : null;
  });
  add('dashboard.opportunities', async () => (await listOpportunities(auth)).recommended.slice(0, 3));

  const settled = await Promise.all(wanted);
  const panels = {};
  for (const panel of settled) panels[panel.key] = panel;

  return {
    persona: 'STUDENT',
    greetingName: profile?.user?.firstName ?? null,
    // The current term is CampusCore's (shown from the SIS schedule), not student_profiles.currentTerm.
    term: null,
    tier: entitlements.tier,
    widgets: entitlements.widgetDetails
      .filter((widget) => widget.category === 'dashboard')
      .map((widget) => widget.key),
    entitlements: entitlements.widgets,
    layout: layout.order,
    hiddenWidgets: [...hidden],
    panels,
  };
}

/**
 * Faculty dashboard panels from CampusCore: the sections it assigns this faculty member (with registration counts)
 * and the class announcements on them. Each source reports its own state, so an unlinked account or an outage is
 * never shown as "no courses". Coursework lives in Moodle (Moodle Teaching), not here.
 */
async function sisTeachingPanels(auth) {
  let sections;
  try {
    sections = await teaching.teachingSections(auth);
  } catch (error) {
    sections = { state: 'UNAVAILABLE', message: error.message, sections: [] };
  }
  const announcements = sections.state === 'OK' ? await teaching.myAnnouncements(auth, { teaching: sections }) : { items: [], sources: {} };
  const courses = sections.sections.map(teaching.dashboardCourse);
  return {
    courses,
    totals: { courses: courses.length, students: courses.reduce((sum, course) => sum + course.enrolledCount, 0) },
    announcements: announcements.items.slice(0, 5).map((a) => ({
      id: a.id,
      title: a.title,
      content: a.content,
      courseCode: a.section.label,
      postedAt: a.publishedAt,
      tags: a.pinned ? ['Pinned'] : [],
    })),
    upcomingAssignments: [],
    sources: {
      courses: { system: 'CAMPUSCORE', state: sections.state, message: sections.message ?? null },
      announcements: { system: 'CAMPUSCORE', state: announcements.sources.campuscore?.state ?? sections.state, moodle: announcements.sources.moodle?.state ?? null },
      coursework: { system: 'MOODLE', state: 'NOT_SHOWN' },
    },
  };
}

/**
 * Faculty dashboard: the sections they teach and the state of each roster. With CampusCore connected the sections
 * and announcements are CampusCore's; otherwise the local course records. `localCourses` (local records only) feeds
 * the follow-up form, whose course field refers to local courses.
 */
export async function getFacultyDashboard(auth) {
  const { tenantId, userId } = auth;
  const base = {
    persona: 'FACULTY',
    entitlements: (await resolveContextEntitlements({ tenantId, context: 'faculty' })).widgets,
    layout: (await getLayout({ userId }, 'faculty')).order,
  };
  const courses = await prisma.course.findMany({
    where: { tenantId, instructorUserId: userId },
    include: {
      _count: { select: { enrollments: true, assignments: true } },
      term: true,
    },
    orderBy: { code: 'asc' },
  });

  const localCourses = courses.map((course) => ({ id: course.id, code: course.code, name: course.name }));
  if (sis.sisConfigured()) return { ...base, ...(await sisTeachingPanels(auth)), localCourses };

  const courseIds = courses.map((course) => course.id);

  const [announcements, upcomingAssignments] = await Promise.all([
    prisma.announcement.findMany({
      where: { tenantId, OR: [{ authorUserId: userId }, { courseId: { in: courseIds } }] },
      include: { course: true },
      orderBy: { postedAt: 'desc' },
      take: 5,
    }),
    prisma.assignment.findMany({
      where: { tenantId, courseId: { in: courseIds }, dueDate: { gte: new Date() } },
      include: { course: true },
      orderBy: { dueDate: 'asc' },
      take: 5,
    }),
  ]);

  return {
    ...base,
    localCourses,
    sources: {
      courses: { system: 'LOCAL_DEMO', state: 'OK' },
      announcements: { system: 'LOCAL_DEMO', state: 'OK' },
      coursework: { system: 'LOCAL_DEMO', state: 'OK' },
    },
    courses: courses.map((course) => ({
      id: course.id,
      code: course.code,
      name: course.name,
      term: course.term?.name ?? null,
      credits: course.credits,
      officeHours: course.officeHours,
      room: course.room,
      days: course.meetingDays ?? [],
      time: course.timeLabel,
      enrolledCount: course._count.enrollments,
      assignmentCount: course._count.assignments,
      dataSource: {
        system: course.sourceSystem,
        externalId: course.externalId,
        lastSyncedAt: course.lastSyncedAt,
      },
    })),
    totals: {
      courses: courses.length,
      students: courses.reduce((sum, course) => sum + course._count.enrollments, 0),
    },
    announcements: announcements.map((announcement) => ({
      id: announcement.id,
      title: announcement.title,
      courseCode: announcement.course?.code ?? null,
      postedAt: announcement.postedAt,
      tags: announcement.tags,
    })),
    upcomingAssignments: upcomingAssignments.map((assignment) => ({
      id: assignment.id,
      title: assignment.title,
      courseCode: assignment.course.code,
      dueDate: assignment.dueDate,
      points: assignment.points,
    })),
  };
}

/** Admin dashboard: tenant counts, persona counts and integration health at a glance. */
export async function getAdminDashboard({ tenantId }) {
  const [
    userCount,
    studentCount,
    facultyCount,
    courseCount,
    enrollmentCount,
    integrations,
    recentLogs,
    tiers,
  ] = await Promise.all([
    prisma.user.count({ where: { tenantId } }),
    prisma.studentProfile.count({ where: { tenantId } }),
    prisma.facultyProfile.count({ where: { tenantId } }),
    prisma.course.count({ where: { tenantId } }),
    prisma.enrollment.count({ where: { tenantId } }),
    prisma.integration.findMany({ where: { tenantId }, orderBy: { key: 'asc' } }),
    prisma.integrationSyncLog.findMany({
      where: { tenantId },
      orderBy: { startedAt: 'desc' },
      take: 8,
      include: { integration: { select: { displayName: true, key: true } } },
    }),
    prisma.studentTier.findMany({
      where: { tenantId },
      include: { _count: { select: { students: true } } },
      orderBy: { rank: 'asc' },
    }),
  ]);

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  const [openRequests, openTickets, formsToReview, openInterventions] = await Promise.all([
    prisma.serviceRequest.count({ where: { tenantId, status: { in: ['PENDING', 'IN_REVIEW', 'NEEDS_INFO'] } } }),
    prisma.supportTicket.count({ where: { tenantId, status: { in: ['OPEN', 'IN_PROGRESS', 'AWAITING_USER'] } } }),
    prisma.formSubmission.count({ where: { tenantId, status: { in: ['SUBMITTED', 'UNDER_REVIEW'] }, form: { requiresReview: true } } }),
    prisma.studentIntervention.count({ where: { tenantId, status: { not: 'RESOLVED' }, type: { not: 'TASK' } } }),
  ]);

  return {
    persona: 'ADMIN',
    operations: { openRequests, openTickets, formsToReview, openInterventions },
    tenant: {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      domain: tenant.domain,
      timezone: tenant.timezone,
    },
    counts: {
      users: userCount,
      students: studentCount,
      faculty: facultyCount,
      courses: courseCount,
      enrollments: enrollmentCount,
    },
    tiers: tiers.map((tier) => ({
      key: tier.key,
      name: tier.name,
      studentCount: tier._count.students,
    })),
    integrationHealth: integrations.map((integration) => ({
      id: integration.id,
      key: integration.key,
      provider: integration.provider,
      displayName: integration.displayName,
      mode: integration.mode,
      enabled: integration.enabled,
      status: integration.status,
      lastSuccessfulSyncAt: integration.lastSuccessfulSyncAt,
      lastAttemptAt: integration.lastAttemptAt,
      lastRecordCount: integration.lastRecordCount,
      lastResponseTimeMs: integration.lastResponseTimeMs,
      lastErrorMessage: integration.lastErrorMessage,
    })),
    recentSyncLogs: recentLogs.map((log) => ({
      id: log.id,
      integration: log.integration.displayName,
      integrationKey: log.integration.key,
      operation: log.operation,
      status: log.status,
      startedAt: log.startedAt,
      durationMs: log.durationMs,
      recordsProcessed: log.recordsProcessed,
      errorMessage: log.errorMessage,
    })),
  };
}

/** Route the caller to the dashboard for their persona. */
export async function getDashboard(auth) {
  if (auth.roles.includes('ADMIN')) return getAdminDashboard(auth);
  if (auth.roles.includes('FACULTY')) return getFacultyDashboard(auth);
  return getStudentDashboard(auth);
}
