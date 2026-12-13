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

const app = express();
const server = createServer(app);
const port = process.env.PORT || 5000;
const clientOrigins = process.env.CLIENT_ORIGIN
  ? process.env.CLIENT_ORIGIN.split(',').map((origin) => origin.trim())
  : ['http://localhost:5173', 'http://127.0.0.1:5173'];
const io = new Server(server, {
  cors: {
    origin: clientOrigins,
    methods: ['GET', 'POST'],
  },
});

app.use(cors());
app.use(express.json({ limit: '128kb' }));
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/live', liveRouter);
app.use('/api', chatRouter);

function leaveVoiceRoom(socket) {
  const roomId = socket.data.voiceRoom;
  if (!roomId) return;

  socket.leave(roomId);
  socket.data.voiceRoom = null;
  socket.to(roomId).emit('voice:peer-left', { peerId: socket.id });
}

function relaySignal(socket, eventName, payload, fieldName) {
  const roomId = socket.data.voiceRoom;
  const targetId = payload?.to;
  const target = targetId && io.sockets.sockets.get(targetId);

  if (!roomId || payload?.roomId !== roomId || !target || target.data.voiceRoom !== roomId) {
    return;
  }

  socket.to(targetId).emit(eventName, {
    from: socket.id,
    [fieldName]: payload[fieldName],
  });
}

io.on('connection', (socket) => {
  socket.on('voice:join', (payload, acknowledge) => {
    const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
    if (!/^[\w-]{1,80}$/.test(roomId)) {
      acknowledge?.({ ok: false, error: 'Invalid room ID.' });
      return;
    }

    if (socket.data.voiceRoom === roomId) {
      const peerId = [...(io.sockets.adapter.rooms.get(roomId) || [])].find((id) => id !== socket.id) || null;
      acknowledge?.({ ok: true, peerId, shouldOffer: Boolean(peerId) });
      return;
    }

    leaveVoiceRoom(socket);
    const members = io.sockets.adapter.rooms.get(roomId) || new Set();
    if (members.size >= 2) {
      acknowledge?.({ ok: false, error: 'This room already has two participants.' });
      return;
    }

    const peerId = [...members][0] || null;
    socket.join(roomId);
    socket.data.voiceRoom = roomId;
    acknowledge?.({ ok: true, peerId, shouldOffer: Boolean(peerId) });
    if (peerId) {
      socket.to(roomId).emit('voice:peer-joined', { peerId: socket.id });
    }
  });

  socket.on('voice:offer', (payload) => relaySignal(socket, 'voice:offer', payload, 'description'));
  socket.on('voice:answer', (payload) => relaySignal(socket, 'voice:answer', payload, 'description'));
  socket.on('voice:ice-candidate', (payload) => relaySignal(socket, 'voice:ice-candidate', payload, 'candidate'));
  socket.on('voice:leave', () => leaveVoiceRoom(socket));
  socket.on('disconnect', () => leaveVoiceRoom(socket));
});

server.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});