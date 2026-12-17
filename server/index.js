const path = require('node:path');
const { createServer } = require('node:http');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const missingSupabaseAuthVariables = ['SUPABASE_URL', 'SUPABASE_ANON_KEY']
  .filter((name) => !process.env[name]?.trim());
if (missingSupabaseAuthVariables.length) {
  console.warn(
    `Supabase authentication is not configured. Add ${missingSupabaseAuthVariables.join(', ')} to server/.env.`,
  );
}

const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const chatRouter = require('./src/routes/chat');
const liveRouter = require('./src/routes/live');
const { verifySupabaseAccessToken } = require('./src/services/supabaseAuth');
const { readPositiveInteger } = require('./src/services/rateLimitConfig');
const { DEFAULT_PUBLIC_PROFILE, getPublicProfile } = require('./src/services/publicProfiles');

const app = express();
const server = createServer(app);
const port = process.env.PORT || 5000;
const isProduction = process.env.NODE_ENV === 'production';

function parseTrustProxySetting(value) {
  const setting = value?.trim().toLowerCase();
  if (!setting) return false;
  if (setting === 'true') return true;
  if (setting === 'false') return false;
  if (/^\d+$/.test(setting)) return Number(setting);
  return setting.split(',').map((item) => item.trim()).filter(Boolean);
}

app.set('trust proxy', parseTrustProxySetting(process.env.TRUST_PROXY));

const joinRateLimitWindowMs = readPositiveInteger('VOICE_JOIN_RATE_LIMIT_WINDOW_MS', 60 * 1000);
const joinUserRateLimit = readPositiveInteger(
  'VOICE_JOIN_USER_RATE_LIMIT',
  isProduction ? 20 : 100,
);
const joinSocketRateLimit = readPositiveInteger(
  'VOICE_JOIN_SOCKET_RATE_LIMIT',
  isProduction ? 20 : 100,
);
const joinAttemptsByUser = new Map();
const configuredOrigins = process.env.ALLOWED_ORIGINS
  ?.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedOrigins = configuredOrigins?.length
  ? configuredOrigins
  : process.env.NODE_ENV === 'production'
    ? []
    : ['http://localhost:5173', 'http://127.0.0.1:5173'];
const corsOptions = {
  origin: allowedOrigins,
  methods: ['GET', 'POST'],
};
const io = new Server(server, {
  cors: corsOptions,
  allowRequest: (request, callback) => {
    const origin = request.headers.origin;
    callback(null, !origin || allowedOrigins.includes(origin));
  },
});

function consumeWindowLimit(bucket, limit, windowMs, now) {
  const activeBucket = !bucket || bucket.resetAt <= now
    ? { count: 0, resetAt: now + windowMs }
    : bucket;

  if (activeBucket.count >= limit) {
    return {
      bucket: activeBucket,
      retryAfterSeconds: Math.max(1, Math.ceil((activeBucket.resetAt - now) / 1000)),
    };
  }

  activeBucket.count += 1;
  return { bucket: activeBucket, retryAfterSeconds: 0 };
}

function consumeJoinRateLimits(socket) {
  const now = Date.now();
  for (const [userId, bucket] of joinAttemptsByUser) {
    if (bucket.resetAt <= now) joinAttemptsByUser.delete(userId);
  }

  const socketResult = consumeWindowLimit(
    socket.data.joinAttemptBucket,
    joinSocketRateLimit,
    joinRateLimitWindowMs,
    now,
  );
  socket.data.joinAttemptBucket = socketResult.bucket;

  const userResult = consumeWindowLimit(
    joinAttemptsByUser.get(socket.data.userId),
    joinUserRateLimit,
    joinRateLimitWindowMs,
    now,
  );
  joinAttemptsByUser.set(socket.data.userId, userResult.bucket);

  return Math.max(socketResult.retryAfterSeconds, userResult.retryAfterSeconds);
}

function getPeerPublicProfile(socket) {
  const profile = socket?.data?.publicProfile;
  return {
    username: typeof profile?.username === 'string'
      ? profile.username
      : DEFAULT_PUBLIC_PROFILE.username,
    avatar_key: typeof profile?.avatar_key === 'string'
      ? profile.avatar_key
      : DEFAULT_PUBLIC_PROFILE.avatar_key,
  };
}

app.use(cors(corsOptions));
app.use(express.json({ limit: '128kb' }));
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/live', liveRouter);
app.use('/api', chatRouter);

io.use(async (socket, next) => {
  const accessToken = socket.handshake.auth?.accessToken;
  const { user, error } = await verifySupabaseAccessToken(accessToken);

  if (error) {
    const socketError = new Error(
      error.code === 'AUTH_REQUIRED'
        ? 'Your sign-in session has expired. Please sign in again.'
        : error.message,
    );
    socketError.data = { code: error.code };
    return next(socketError);
  }

  socket.data.userId = user.id;
  socket.data.accessToken = accessToken;
  return next();
});

function leaveVoiceRoom(socket) {
  const roomId = socket.data.voiceRoom;
  if (!roomId || !socket.data.userId) return;

  socket.leave(roomId);
  socket.data.voiceRoom = null;
  socket.to(roomId).emit('voice:peer-left', { peerId: socket.id });
}

async function findPeerRoom(socket, roomId, inviteCode) {
  const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseAnonKey) {
    return { error: 'Room verification is not configured on the server.' };
  }

  try {
    const rpcUrl = new URL(`${supabaseUrl}/rest/v1/rpc/authorize_peer_room`);

    const response = await fetch(rpcUrl, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey,
        authorization: `Bearer ${socket.data.accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        p_room_id: roomId,
        p_invite_code: inviteCode,
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (response.status === 401 || response.status === 403) {
      return {
        error: 'Your sign-in session has expired. Please sign in again.',
        code: 'AUTH_REQUIRED',
      };
    }
    if (!response.ok) {
      console.error(`Supabase room verification failed with status ${response.status}.`);
      return { error: 'Could not verify this room right now. Please try again.' };
    }

    const rooms = await response.json();
    if (!Array.isArray(rooms)) {
      return { error: 'Could not verify this room right now. Please try again.' };
    }
    const room = rooms[0] || null;
    if (
      room
      && (
        room.id !== roomId
        || room.mode !== 'peer'
        || !['English', 'Hindi', 'Spanish'].includes(room.language)
      )
    ) {
      return { error: 'Could not verify this room right now. Please try again.' };
    }
    return { room };
  } catch (error) {
    console.error('Supabase room verification request failed:', error.name || 'unknown error');
    return { error: 'Could not verify this room right now. Please try again.' };
  }
}

function relaySignal(socket, eventName, payload, fieldName) {
  const roomId = socket.data.voiceRoom;
  if (
    !roomId
    || !socket.data.userId
    || !socket.rooms.has(roomId)
    || payload?.roomId !== roomId
  ) {
    return;
  }

  const members = io.sockets.adapter.rooms.get(roomId) || new Set();
  const targetId = [...members].find((id) => id !== socket.id);
  const target = targetId && io.sockets.sockets.get(targetId);
  if (
    !target
    || target.data.voiceRoom !== roomId
    || !target.rooms.has(roomId)
    || !target.data.userId
    || target.data.userId === socket.data.userId
  ) return;

  target.emit(eventName, {
    from: socket.id,
    [fieldName]: payload[fieldName],
  });
}

io.on('connection', (socket) => {
  socket.on('voice:join', async (payload, acknowledge) => {
    if (!socket.data.userId) {
      acknowledge?.({ ok: false, error: 'A valid sign-in session is required.' });
      return;
    }

    const retryAfterSeconds = consumeJoinRateLimits(socket);
    if (retryAfterSeconds) {
      acknowledge?.({
        ok: false,
        error: 'Too many room join attempts. Please wait before trying again.',
        retryAfterSeconds,
      });
      return;
    }

    const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
    if (!/^[\w-]{1,80}$/.test(roomId)) {
      acknowledge?.({ ok: false, error: 'Invalid room ID.' });
      return;
    }
    const inviteCode = typeof payload?.inviteCode === 'string'
      ? payload.inviteCode.trim()
      : null;
    if (inviteCode && !/^[a-f0-9]{32}$/i.test(inviteCode)) {
      acknowledge?.({
        ok: false,
        error: 'This room does not exist or is no longer available.',
      });
      return;
    }

    if (socket.data.joinInProgress) {
      acknowledge?.({ ok: false, error: 'A room join is already being checked. Please wait.' });
      return;
    }

    socket.data.joinInProgress = true;
    try {
      const { room, error, code } = await findPeerRoom(socket, roomId, inviteCode);
      if (error) {
        acknowledge?.({ ok: false, error, code });
        if (code === 'AUTH_REQUIRED') {
          socket.data.accessToken = null;
          socket.disconnect(true);
        }
        return;
      }
      if (!room) {
        if (socket.data.voiceRoom === roomId) leaveVoiceRoom(socket);
        acknowledge?.({ ok: false, error: 'This room does not exist or is no longer available.' });
        return;
      }

      if (socket.data.voiceRoom === roomId) {
        const peerId = [...(io.sockets.adapter.rooms.get(roomId) || [])]
          .find((id) => id !== socket.id) || null;
        socket.data.publicProfile = await getPublicProfile(
          socket.data.userId,
          socket.data.accessToken,
        );
        const peer = peerId && io.sockets.sockets.get(peerId);
        const result = {
          ok: true,
          peerId,
          shouldOffer: Boolean(peerId),
          language: room.language,
        };
        if (peerId) Object.assign(result, getPeerPublicProfile(peer));
        acknowledge?.(result);
        return;
      }

      const members = io.sockets.adapter.rooms.get(roomId) || new Set();
      const peerId = [...members][0] || null;
      const peer = peerId && io.sockets.sockets.get(peerId);
      if (peer?.data.userId === socket.data.userId) {
        acknowledge?.({ ok: false, error: 'You are already connected to this room.' });
        return;
      }
      if (members.size >= 2) {
        acknowledge?.({ ok: false, error: 'This room already has two participants.' });
        return;
      }

      const publicProfile = await getPublicProfile(
        socket.data.userId,
        socket.data.accessToken,
      );
      socket.data.publicProfile = publicProfile;
      leaveVoiceRoom(socket);
      socket.join(roomId);
      socket.data.voiceRoom = roomId;
      const result = {
        ok: true,
        peerId,
        shouldOffer: Boolean(peerId),
        language: room.language,
      };
      if (peerId) Object.assign(result, getPeerPublicProfile(peer));
      acknowledge?.(result);
      if (peerId) {
        socket.to(roomId).emit('voice:peer-joined', {
          peerId: socket.id,
          username: publicProfile.username,
          avatar_key: publicProfile.avatar_key,
        });
      }
    } finally {
      socket.data.joinInProgress = false;
    }
  });

  socket.on('voice:offer', (payload) => relaySignal(socket, 'voice:offer', payload, 'description'));
  socket.on('voice:answer', (payload) => relaySignal(socket, 'voice:answer', payload, 'description'));
  socket.on('voice:ice-candidate', (payload) => relaySignal(socket, 'voice:ice-candidate', payload, 'candidate'));
  socket.on('voice:mute', (payload) => {
    if (typeof payload?.muted !== 'boolean') return;
    relaySignal(socket, 'voice:mute', payload, 'muted');
  });
  socket.on('voice:leave', () => leaveVoiceRoom(socket));
  socket.on('disconnect', () => {
    leaveVoiceRoom(socket);
    socket.data.accessToken = null;
    socket.data.userId = null;
  });
});

server.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});