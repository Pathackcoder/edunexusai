import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { ErrorCode } from '../utils/errors.js';

/** Brute-force guard on the credential endpoint. Disabled under tests. */
export const loginRateLimiter = rateLimit({
  windowMs: env.rateLimit.loginWindowMs,
  max: env.isTest ? 10_000 : env.rateLimit.loginMax,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    error: {
      code: ErrorCode.RATE_LIMITED,
      message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
    },
  },
});

/** Light global ceiling so a runaway client cannot saturate the dev server. */
export const apiRateLimiter = rateLimit({
  windowMs: 60_000,
  max: env.isTest ? 100_000 : 600,
  standardHeaders: true,
  legacyHeaders: false,
  // The analytics tracker has its own limits (modules/analytics/analyticsRoutes.js) and must not use up a campus's shared budget.
  skip: (req) => req.path === '/v1/analytics/events' || req.path === '/v1/analytics/presence',
  message: {
    success: false,
    error: { code: ErrorCode.RATE_LIMITED, message: 'Too many requests. Please slow down.' },
  },
});

/** Global search: a per-account ceiling (after requireAuth); the header debounces typing, so this is generous. */
export const searchRateLimiter = rateLimit({
  windowMs: 60_000,
  max: env.isTest ? 100_000 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `search:${req.auth?.userId ?? 'anonymous'}`,
  message: {
    success: false,
    error: { code: ErrorCode.RATE_LIMITED, message: 'Too many searches. Please wait a moment and try again.' },
  },
});

/**
 * Campus Directory: a per-account ceiling (it runs after requireAuth) so a signed-in session cannot
 * page through every name and email in the identity provider at machine speed.
 */
export const directoryRateLimiter = rateLimit({
  windowMs: 60_000,
  max: env.isTest ? 100_000 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `directory:${req.auth?.userId ?? 'anonymous'}`,
  message: {
    success: false,
    error: { code: ErrorCode.RATE_LIMITED, message: 'Too many directory searches. Please wait a minute and try again.' },
  },
});
