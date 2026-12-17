const express = require('express');
const { randomBytes } = require('node:crypto');
const { GoogleGenAI } = require('@google/genai');
const requireSupabaseAuth = require('../middleware/requireSupabaseAuth');
const {
  supportedLanguages,
  supportedLevels,
  supportedScenarios,
  supportedPersonas,
} = require('../practiceOptions');

const router = express.Router();
const SESSION_LIMIT_MS = 5 * 60 * 1000;
const TOKEN_EXPIRY_BUFFER_MS = 30 * 1000;
const SESSION_LEASE_MS = SESSION_LIMIT_MS + TOKEN_EXPIRY_BUFFER_MS;
const NEW_SESSION_WINDOW_MS = 60 * 1000;
const PRODUCTION_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const PRODUCTION_RATE_LIMIT_MAX_REQUESTS = 10;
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

const scenarioInstructions = {
  free_chat: 'Have an open-ended, natural conversation without imposing a fixed situation.',
  restaurant: 'Role-play a restaurant visit, including ordering, menu questions, and polite requests.',
  job_interview: 'Practice a job interview with relevant questions and professional conversation.',
  airport_travel: 'Role-play airport and travel situations such as check-in, directions, and boarding.',
  shopping: 'Role-play shopping situations such as asking about items, prices, and choices.',
  doctor_visit: 'Role-play a visit to a doctor for language practice only; do not provide medical advice.',
};
const personaInstructions = {
  friendly_friend: 'Be warm, friendly, and encouraging.',
  strict_teacher: 'Be a firm, precise teacher while remaining respectful and supportive.',
  interviewer: 'Be a professional interviewer who asks relevant, focused questions.',
};

function createSystemInstruction(room) {
  const hindiHelpInstruction = room.hindiHelp
    ? `If the learner appears stuck or asks for help, give one short explanatory sentence in Hindi, then continue in ${room.language}. Do not keep speaking Hindi.`
    : `Speak only in ${room.language}.`

  return `You are a speaking-practice partner. ${personaInstructions[room.persona]} ${scenarioInstructions[room.scenario]} Speak in ${room.language} at a level appropriate for a ${room.level} learner. Reply in 1-3 short sentences and ask exactly one follow-up question per turn. ${hindiHelpInstruction}`
}

async function loadLiveRoom(req, roomId) {
  const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseAnonKey) {
    return { error: 'Room verification is not configured on the server.', status: 503 };
  }

  try {
    const roomUrl = new URL(`${supabaseUrl}/rest/v1/rooms`);
    roomUrl.searchParams.set(
      'select',
      'id,owner_id,mode,language,level,scenario,persona,hindi_help',
    );
    roomUrl.searchParams.set('id', `eq.${roomId}`);
    roomUrl.searchParams.set('limit', '1');

    const response = await fetch(roomUrl, {
      headers: {
        apikey: supabaseAnonKey,
        authorization: req.get('authorization'),
      },
      signal: AbortSignal.timeout(5000),
    });

    if (response.status === 401 || response.status === 403) {
      return { error: 'Your sign-in session has expired. Please sign in again.', status: 401 };
    }
    if (!response.ok) {
      console.error(`Supabase Live room lookup failed with status ${response.status}.`);
      return { error: 'Could not verify this Live room right now. Please try again.', status: 502 };
    }

    const rooms = await response.json();
    if (!Array.isArray(rooms)) {
      return { error: 'Could not verify this Live room right now. Please try again.', status: 502 };
    }
    return { room: rooms[0] || null };
  } catch (error) {
    console.error('Supabase Live room lookup failed:', error.name || 'unknown error');
    return { error: 'Could not verify this Live room right now. Please try again.', status: 502 };
  }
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
  const { roomId } = req.body || {};
  if (typeof roomId !== 'string' || !roomId.trim() || roomId.length > 80) {
    return res.status(400).json({ error: 'A valid Live room ID is required.' });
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

  const { room, error, status } = await loadLiveRoom(req, roomId.trim());
  if (error) return res.status(status).json({ error });
  if (!room) {
    return res.status(404).json({ error: 'This Live room does not exist or is no longer available.' });
  }
  if (room.mode !== 'live') {
    return res.status(400).json({ error: 'This is not a Live practice room.' });
  }
  if (room.owner_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the room owner can start a Live session in this room.' });
  }

  const liveRoom = {
    language: room.language,
    level: room.level,
    scenario: room.scenario ?? 'free_chat',
    persona: room.persona ?? 'friendly_friend',
    hindiHelp: room.hindi_help ?? false,
  };
  if (
    !supportedLanguages.has(liveRoom.language)
    || !supportedLevels.has(liveRoom.level)
    || !supportedScenarios.has(liveRoom.scenario)
    || !supportedPersonas.has(liveRoom.persona)
    || typeof liveRoom.hindiHelp !== 'boolean'
  ) {
    return res.status(500).json({ error: 'This Live room has invalid practice settings.' });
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
              parts: [{ text: createSystemInstruction(liveRoom) }],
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
