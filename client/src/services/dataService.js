import { supabase } from './supabaseClient.js'
import { DEFAULT_LIVE_PERSONA, DEFAULT_LIVE_SCENARIO, normalizeLiveRoomOptions, validateLiveRoomOptions } from './roomOptions.js'

function getClient() {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set the client environment variables and restart Vite.')
  }
  return supabase
}

export function mapRoom(row) {
  const liveOptions = normalizeLiveRoomOptions({
    scenario: row.scenario,
    persona: row.persona,
    hindiHelp: row.hindi_help,
  })
  return {
    id: row.id,
    ownerId: row.owner_id,
    language: row.language,
    level: row.level,
    topic: row.topic,
    mode: row.mode,
    visibility: row.visibility,
    ...liveOptions,
    createdAt: row.created_at,
  }
}

export function canUserSeeRoom(room, userId) {
  if (!room || !userId) return false

  const ownerId = room.ownerId ?? room.owner_id
  const mode = String(room.mode || '').toLowerCase()
  return ownerId === userId || (mode === 'peer' && room.visibility === 'public')
}

function mapSession(row) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    roomId: row.room_id,
    mode: row.mode,
    language: row.language,
    speakingSeconds: row.speaking_seconds,
    speakingTimeEstimated: row.speaking_time_estimated,
    fillerItems: row.filler_items,
    fillerTotal: row.filler_total,
    mistakes: row.grammar_mistakes,
    feedbackStatus: row.feedback_status,
    createdAt: row.created_at,
  }
}

export async function listRooms() {
  const { data, error } = await getClient()
    .from('rooms')
    .select('id, owner_id, language, level, topic, mode, visibility, scenario, persona, hindi_help, created_at')
    .order('created_at', { ascending: false })

  if (error) throw new Error(`Could not load rooms: ${error.message}`)
  return data.map(mapRoom)
}

export async function createRoom(ownerId, details) {
  const liveOptions = details.mode === 'live'
    ? normalizeLiveRoomOptions(details)
    : {
      scenario: DEFAULT_LIVE_SCENARIO,
      persona: DEFAULT_LIVE_PERSONA,
      hindiHelp: false,
    }
  if (details.mode === 'live') validateLiveRoomOptions(liveOptions)
  const visibility = details.mode === 'live'
    ? 'private'
    : details.visibility === undefined
      ? 'public'
      : details.visibility
  if (!['public', 'private'].includes(visibility)) {
    throw new Error('Room visibility must be public or private.')
  }

  const { data, error } = await getClient()
    .from('rooms')
    .insert({
      owner_id: ownerId,
      language: details.language,
      level: details.level,
      topic: details.topic,
      mode: details.mode,
      visibility,
      scenario: liveOptions.scenario,
      persona: liveOptions.persona,
      hindi_help: liveOptions.hindiHelp,
    })
    .select('id, owner_id, language, level, topic, mode, visibility, scenario, persona, hindi_help, created_at')
    .single()

  if (error) throw new Error(`Could not create room: ${error.message}`)
  return mapRoom(data)
}

export async function updateRoom(ownerId, roomId, details) {
  const updates = {
    language: details.language,
    level: details.level,
    topic: details.topic,
    mode: details.mode,
  }
  if (details.mode === 'live') {
    const liveOptions = normalizeLiveRoomOptions(details)
    validateLiveRoomOptions(liveOptions)
    updates.scenario = liveOptions.scenario
    updates.persona = liveOptions.persona
    updates.hindi_help = liveOptions.hindiHelp
  }

  const { data, error } = await getClient()
    .from('rooms')
    .update(updates)
    .eq('id', roomId)
    .eq('owner_id', ownerId)
    .select('id, owner_id, language, level, topic, mode, visibility, scenario, persona, hindi_help, created_at')
    .single()

  if (error) throw new Error(`Could not update room: ${error.message}`)
  return mapRoom(data)
}

export async function deleteRoom(ownerId, roomId) {
  const { error } = await getClient()
    .from('rooms')
    .delete()
    .eq('id', roomId)
    .eq('owner_id', ownerId)
    .select('id')
    .single()

  if (error) throw new Error(`Could not delete room: ${error.message}`)
}

export async function listSessions(ownerId) {
  const { data, error } = await getClient()
    .from('sessions')
    .select('id, owner_id, room_id, mode, language, speaking_seconds, speaking_time_estimated, filler_items, filler_total, grammar_mistakes, feedback_status, created_at')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) throw new Error(`Could not load sessions: ${error.message}`)
  return data.map(mapSession)
}

export async function createSession(ownerId, roomId, summary) {
  let mode = summary.mode
  let language = summary.language

  if (!mode || !language) {
    const { data: room, error: roomError } = await getClient()
      .from('rooms')
      .select('mode, language')
      .eq('id', roomId)
      .single()

    if (roomError) throw new Error(`Could not load session room: ${roomError.message}`)
    mode = mode || room.mode
    language = language || room.language
  }

  if (!['live', 'peer'].includes(mode)) {
    throw new Error('Session mode must be live or peer.')
  }
  if (!['English', 'Hindi', 'Spanish'].includes(language)) {
    throw new Error('Session language is not supported.')
  }

  const { data, error } = await getClient()
    .from('sessions')
    .insert({
      owner_id: ownerId,
      room_id: roomId,
      mode,
      language,
      speaking_seconds: summary.speakingSeconds,
      filler_total: summary.fillerTotal,
    })
    .select('id, owner_id, room_id, mode, language, speaking_seconds, speaking_time_estimated, filler_items, filler_total, grammar_mistakes, feedback_status, created_at')
    .single()

  if (error) throw new Error(`Could not save session: ${error.message}`)
  return mapSession(data)
}

export async function getRoomInviteCode(roomId) {
  const { data, error } = await getClient()
    .from('room_invites')
    .select('code')
    .eq('room_id', roomId)
    .single()

  if (error) throw new Error(`Could not load the room invite: ${error.message}`)
  return data.code
}
