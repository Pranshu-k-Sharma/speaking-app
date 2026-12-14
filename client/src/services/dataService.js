import { supabase } from './supabaseClient.js'

function getClient() {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set the client environment variables and restart Vite.')
  }
  return supabase
}

export function mapRoom(row) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    language: row.language,
    level: row.level,
    topic: row.topic,
    mode: row.mode,
    createdAt: row.created_at,
  }
}

function mapSession(row) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    roomId: row.room_id,
    speakingSeconds: row.speaking_seconds,
    speakingTimeEstimated: row.speaking_time_estimated,
    fillerItems: row.filler_items,
    fillerTotal: row.filler_total,
    mistakes: row.grammar_mistakes,
    feedbackStatus: row.feedback_status,
    createdAt: row.created_at,
  }
}

function feedbackStatusForDatabase(status) {
  return status === 'loading' ? 'pending' : status
}

export async function listRooms() {
  const { data, error } = await getClient()
    .from('rooms')
    .select('id, owner_id, language, level, topic, mode, created_at')
    .order('created_at', { ascending: false })

  if (error) throw new Error(`Could not load rooms: ${error.message}`)
  return data.map(mapRoom)
}

export async function createRoom(ownerId, details) {
  const { data, error } = await getClient()
    .from('rooms')
    .insert({
      owner_id: ownerId,
      language: details.language,
      level: details.level,
      topic: details.topic,
      mode: details.mode,
    })
    .select('id, owner_id, language, level, topic, mode, created_at')
    .single()

  if (error) throw new Error(`Could not create room: ${error.message}`)
  return mapRoom(data)
}

export async function updateRoom(ownerId, roomId, details) {
  const { data, error } = await getClient()
    .from('rooms')
    .update({
      language: details.language,
      level: details.level,
      topic: details.topic,
      mode: details.mode,
    })
    .eq('id', roomId)
    .eq('owner_id', ownerId)
    .select('id, owner_id, language, level, topic, mode, created_at')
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
    .select('id, owner_id, room_id, speaking_seconds, speaking_time_estimated, filler_items, filler_total, grammar_mistakes, feedback_status, created_at')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) throw new Error(`Could not load sessions: ${error.message}`)
  return data.map(mapSession)
}

export async function createSession(ownerId, roomId, summary) {
  const { data, error } = await getClient()
    .from('sessions')
    .insert({
      owner_id: ownerId,
      room_id: roomId,
      speaking_seconds: summary.speakingSeconds,
      speaking_time_estimated: summary.speakingTimeEstimated,
      filler_items: summary.fillerItems,
      filler_total: summary.fillerTotal,
      grammar_mistakes: summary.mistakes,
      feedback_status: feedbackStatusForDatabase(summary.feedbackStatus),
    })
    .select('id, owner_id, room_id, speaking_seconds, speaking_time_estimated, filler_items, filler_total, grammar_mistakes, feedback_status, created_at')
    .single()

  if (error) throw new Error(`Could not save session: ${error.message}`)
  return mapSession(data)
}

export async function updateSession(ownerId, sessionId, summary) {
  const { data, error } = await getClient()
    .from('sessions')
    .update({
      speaking_seconds: summary.speakingSeconds,
      speaking_time_estimated: summary.speakingTimeEstimated,
      filler_items: summary.fillerItems,
      filler_total: summary.fillerTotal,
      grammar_mistakes: summary.mistakes,
      feedback_status: feedbackStatusForDatabase(summary.feedbackStatus),
    })
    .eq('id', sessionId)
    .eq('owner_id', ownerId)
    .select('id, owner_id, room_id, speaking_seconds, speaking_time_estimated, filler_items, filler_total, grammar_mistakes, feedback_status, created_at')
    .single()

  if (error) throw new Error(`Could not update session: ${error.message}`)
  return mapSession(data)
}
