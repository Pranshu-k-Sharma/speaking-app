const { rateLimit } = require('express-rate-limit');
const { readPositiveInteger } = require('../services/rateLimitConfig');

const isProduction = process.env.NODE_ENV === 'production';
const DEFAULT_WINDOW_MS = 60 * 1000;
const DEFAULT_AUTHENTICATED_LIMIT = isProduction ? 20 : 100;
const DEFAULT_PRE_AUTH_IP_LIMIT = isProduction ? 300 : 1000;
const DEFAULT_PRE_AUTH_IP_WINDOW_MS = 15 * 60 * 1000;
const preAuthIpLimiter = createLimiter({
  limit: readPositiveInteger('AI_PRE_AUTH_IP_RATE_LIMIT', DEFAULT_PRE_AUTH_IP_LIMIT),
  windowMs: readPositiveInteger('AI_PRE_AUTH_IP_WINDOW_MS', DEFAULT_PRE_AUTH_IP_WINDOW_MS),
  message: 'Too many requests from your network. Please try again later.',
});

function createLimiter({ limit, windowMs, keyGenerator, message }) {
  return rateLimit({
    windowMs,
    limit,
    ...(keyGenerator && {
      keyGenerator,
      validate: { keyGeneratorIpFallback: false },
    }),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: message }),
  });
}

function createAiRateLimiters(endpoint) {
  const prefix = endpoint.toUpperCase();
  const windowMs = readPositiveInteger(`${prefix}_RATE_LIMIT_WINDOW_MS`, DEFAULT_WINDOW_MS);
  const userLimit = readPositiveInteger(`${prefix}_USER_RATE_LIMIT`, DEFAULT_AUTHENTICATED_LIMIT);
  const ipLimit = readPositiveInteger(`${prefix}_IP_RATE_LIMIT`, DEFAULT_AUTHENTICATED_LIMIT);
  const endpointLabel = endpoint === 'chat' ? 'chat' : 'feedback';

  return {
    preAuthIp: preAuthIpLimiter,
    user: createLimiter({
      limit: userLimit,
      windowMs,
      keyGenerator: (req) => req.user.id,
      message: `Too many ${endpointLabel} requests. Please wait a moment and try again.`,
    }),
    ip: createLimiter({
      limit: ipLimit,
      windowMs,
      message: `Too many ${endpointLabel} requests from this network. Please try again shortly.`,
    }),
  };
}

module.exports = { createAiRateLimiters };
