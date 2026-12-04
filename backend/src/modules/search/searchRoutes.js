import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/auth.js';
import { searchRateLimiter } from '../../middleware/rateLimit.js';
import { globalSearch } from './searchService.js';

/** GET /search?q= — the header's global search (records the signed-in person may open). */
export const searchRoutes = Router();
searchRoutes.use(requireAuth, searchRateLimiter);
searchRoutes.get(
  '/',
  validate({ query: z.object({ q: z.string().trim().min(2).max(80) }) }),
  asyncHandler(async (req, res) => sendSuccess(res, await globalSearch(req.auth, req.validatedQuery))),
);
