import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth, requireStudentProfile } from '../../middleware/auth.js';
import { getDashboard, getStudentDashboard } from './dashboardService.js';
import { DASHBOARD_KEYS, getLayoutWithLibrary, resetLayout, saveLayout } from './layoutService.js';

export const dashboardRoutes = Router();
dashboardRoutes.use(requireAuth);

/** One endpoint, three personas. The caller's roles decide which shape comes back. */
dashboardRoutes.get(
  '/',
  asyncHandler(async (req, res) => sendSuccess(res, await getDashboard(req.auth))),
);

/**
 * The student context's dashboard, explicitly. Unlike GET / (which picks one persona), this
 * always answers with the caller's OWN student record, so a person who also teaches gets
 * their student dashboard here. No STUDENT role: 403. Role without a student record: 404.
 */
dashboardRoutes.get(
  '/student',
  requireStudentProfile,
  asyncHandler(async (req, res) => sendSuccess(res, await getStudentDashboard(req.auth))),
);

const keyParam = z.object({ key: z.enum(DASHBOARD_KEYS) });
// A widget key (dashboard.library, faculty.courses) or a published CMS content card (cms.<id>).
const layoutKey = z.string().trim().regex(/^(?:[a-z]+(?:\.[a-z0-9_]+)+|cms\.[A-Za-z0-9_-]{1,64})$/, 'Unknown widget identifier.');

/**
 * Personal dashboard layout, per user: widget order and (student dashboard) hidden widgets. GET also lists the
 * widgets this user may place (the widget library). Every key is checked against the user's entitlements on save.
 */
dashboardRoutes.get('/layout/:key', validate({ params: keyParam }), asyncHandler(async (req, res) => sendSuccess(res, await getLayoutWithLibrary(req.auth, req.params.key))));
dashboardRoutes.put(
  '/layout/:key',
  validate({ params: keyParam, body: z.object({ order: z.array(layoutKey).max(60), hidden: z.array(layoutKey).max(60).optional() }).strict() }),
  asyncHandler(async (req, res) => sendSuccess(res, await saveLayout(req.auth, req.params.key, req.body))),
);
dashboardRoutes.delete('/layout/:key', validate({ params: keyParam }), asyncHandler(async (req, res) => sendSuccess(res, await resetLayout(req.auth, req.params.key))));
