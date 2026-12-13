const express = require('express');
const { randomBytes } = require('node:crypto');
const { GoogleGenAI } = require('@google/genai');
const requireSupabaseAuth = require('../middleware/requireSupabaseAuth');
const { supportedLanguages, supportedLevels } = require('../practiceOptions');

const router = express.Router();
const SESSION_LIMIT_MS = 5 * 60 * 1000;
const TOKEN_EXPIRY_BUFFER_MS = 30 * 1000;
const SESSION_LEASE_MS = SESSION_LIMIT_MS + TOKEN_EXPIRY_BUFFER_MS;
const NEW_SESSION_WINDOW_MS = 60 * 1000;
const PRODUCTION_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const PRODUCTION_RATE_LIMIT_MAX_REQUESTS = 3;
const DEVELOPMENT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const DEVELOPMENT_RATE_LIMIT_MAX_REQUESTS = 20;
const isProduction = process.env.NODE_ENV === 'production';

function readPositiveInteger(name, fallback) {
  const rawValue = process.env[name]?.trim();
  if (!rawValue) return fallback;

  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return value;
}

const configuredLimit = readPositiveInteger(
  'LIVE_TOKEN_LIMIT',
  isProduction ? PRODUCTION_RATE_LIMIT_MAX_REQUESTS : DEVELOPMENT_RATE_LIMIT_MAX_REQUESTS,
);
const configuredWindowMs = readPositiveInteger(
  'LIVE_TOKEN_WINDOW_MS',
  isProduction ? PRODUCTION_RATE_LIMIT_WINDOW_MS : DEVELOPMENT_RATE_LIMIT_WINDOW_MS,
);
const RATE_LIMIT_MAX_REQUESTS = isProduction
  ? Math.min(configuredLimit, PRODUCTION_RATE_LIMIT_MAX_REQUESTS)
  : configuredLimit;
const RATE_LIMIT_WINDOW_MS = isProduction
  ? Math.max(configuredWindowMs, PRODUCTION_RATE_LIMIT_WINDOW_MS)
  : configuredWindowMs;
const rateLimitBuckets = new Map();
const sessionLeases = new Map();

function purgeExpiredState(now) {
  for (const [key, bucket] of rateLimitBuckets) {
    if (bucket.resetAt <= now) rateLimitBuckets.delete(key);
  }
  for (const [userId, lease] of sessionLeases) {
    if (lease.expiresAt <= now) sessionLeases.delete(userId);
  }
}

function consumeRateLimits(keys, now) {
  purgeExpiredState(now);

  const buckets = keys.map((key) => (
    rateLimitBuckets.get(key) || { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS }
  ));
  const limitedBucket = buckets.find((bucket) => bucket.count >= RATE_LIMIT_MAX_REQUESTS);
  if (limitedBucket) {
    return Math.max(1, Math.ceil((limitedBucket.resetAt - now) / 1000));
  }

  keys.forEach((key, index) => {
    const bucket = buckets[index];
    bucket.count += 1;
    rateLimitBuckets.set(key, bucket);
  });
  return 0;
}

function createSystemInstruction(language, level) {
  return `You are a friendly speaking partner. Speak in ${language} at a level appropriate for a ${level} learner. Reply in 1-3 short sentences and ask exactly one follow-up question per turn.`;
}

router.post('/session/end', requireSupabaseAuth, (req, res) => {
  const { leaseId } = req.body || {};
  if (typeof leaseId !== 'string' || !leaseId) {
    return res.status(400).json({ error: 'A Live session lease ID is required.' });
  }

  const lease = sessionLeases.get(req.user.id);
  if (lease?.id === leaseId) {
    sessionLeases.delete(req.user.id);
  }
  return res.status(204).end();
});

router.post('/token', requireSupabaseAuth, async (req, res) => {
  const { language, level } = req.body || {};
  if (!supportedLanguages.has(language)) {
    return res.status(400).json({ error: 'Language must be English, Hindi, or Spanish.' });
  }
  if (!supportedLevels.has(level)) {
    return res.status(400).json({ error: 'Level must be Beginner, Intermediate, or Advanced.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'Live voice is not configured. Set GEMINI_API_KEY on the server.' });
  }

  const now = Date.now();
  purgeExpiredState(now);
  if (sessionLeases.has(req.user.id)) {
    return res.status(409).json({ error: 'A Live session is already active for this user.' });
  }

  const retryAfterSeconds = consumeRateLimits(
    [`user:${req.user.id}`, `ip:${req.ip}`],
    now,
  );
  if (retryAfterSeconds) {
    res.set('Retry-After', String(retryAfterSeconds));
    return res.status(429).json({ error: 'Too many Live session requests. Please try again later.' });
  }

  const lease = {
    id: randomBytes(24).toString('hex'),
    expiresAt: now + SESSION_LEASE_MS,
  };
  sessionLeases.set(req.user.id, lease);
  const model = process.env.GEMINI_LIVE_MODEL?.trim() || 'gemini-4-live';

  try {
    const client = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: 'v1beta' },
    });
    const token = await client.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(lease.expiresAt).toISOString(),
        newSessionExpireTime: new Date(now + NEW_SESSION_WINDOW_MS).toISOString(),
        liveConnectConstraints: {
          model,
          config: {
            responseModalities: ['AUDIO'],
            systemInstruction: {
              parts: [{ text: createSystemInstruction(language, level) }],
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        },
      },
    });

    if (!token?.name) {
      throw new Error('Gemini did not return an ephemeral token.');
    }

    return res.json({ token: token.name, model, leaseId: lease.id });
  } catch (error) {
    if (sessionLeases.get(req.user.id)?.id === lease.id) {
      sessionLeases.delete(req.user.id);
    }
    console.error('Gemini Live token request failed:', error.status || error.name || 'unknown error');
    return res.status(502).json({ error: 'A Live session token could not be created. Please try again.' });
  }
});

module.exports = router;
