import { supabase } from './supabaseClient.js'

export const AVATAR_KEYS = [
  'sunrise', 'orbit', 'sprout', 'comet', 'wave', 'ember',
  'cloud', 'leaf', 'moon', 'spark', 'tide', 'bloom',
  ...Array.from({ length: 28 }, (_, index) => `av${String(index + 1).padStart(2, '0')}`),
]

export const DEFAULT_PROFILE = Object.freeze({
  username: 'Guest',
  avatar_key: 'sunrise',
})

const reservedUsernames = new Set([
  'admin', 'administrator', 'anthropic', 'api', 'auth', 'billing',
  'bot', 'claude', 'contact', 'dicebear', 'feedback', 'github', 'google',
  'guest', 'help', 'legal', 'login', 'mod', 'moderator', 'moderators',
  'null', 'official', 'openai', 'owner', 'privacy', 'profile', 'root',
  'say_hello', 'sayhello', 'security', 'service', 'staff', 'supabase',
  'support', 'support_team', 'system', 'team', 'terms', 'user', 'users',
])

function getClient() {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set the client environment variables and restart Vite.')
  }
  return supabase
}

export function validateUsername(username) {
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    return 'Use 3 to 20 characters: letters, numbers, and underscores only.'
  }
  if (reservedUsernames.has(username.toLowerCase())) {
    return 'That username is reserved. Please choose another.'
  }
  return ''
}

export function normalizeProfile(profile) {
  if (
    typeof profile?.username !== 'string'
    || !/^[A-Za-z0-9_]{3,20}$/.test(profile.username)
    || !AVATAR_KEYS.includes(profile.avatar_key)
  ) {
    return { ...DEFAULT_PROFILE }
  }
  return { username: profile.username, avatar_key: profile.avatar_key }
}

export async function getCurrentProfile(userId) {
  const { data, error } = await getClient()
    .from('public_profiles')
    .select('user_id, username, avatar_key')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) throw new Error(`Could not load your profile: ${error.message}`)
  return data ? { user_id: data.user_id, ...normalizeProfile(data) } : { ...DEFAULT_PROFILE }
}

export async function listPublicProfiles(userIds) {
  const ids = [...new Set(userIds)].filter(Boolean)
  if (!ids.length) return {}

  const { data, error } = await getClient()
    .from('public_profiles')
    .select('user_id, username, avatar_key')
    .in('user_id', ids)

  if (error) throw new Error(`Could not load room owner profiles: ${error.message}`)
  return Object.fromEntries(data.map((profile) => [
    profile.user_id,
    normalizeProfile(profile),
  ]))
}

export async function updateCurrentProfile(userId, { username, avatar_key: avatarKey }) {
  const validationError = validateUsername(username)
  if (validationError) throw new Error(validationError)
  if (!AVATAR_KEYS.includes(avatarKey)) throw new Error('Please pick an avatar from the list.')

  const { data, error } = await getClient()
    .from('public_profiles')
    .update({ username, avatar_key: avatarKey })
    .eq('user_id', userId)
    .select('user_id, username, avatar_key')
    .single()

  if (error?.code === '23505') {
    throw new Error('That username is already taken. Please choose another.')
  }
  if (error?.code === '23514') {
    throw new Error(validateUsername(username) || 'Please pick an avatar from the list.')
  }
  if (error) throw new Error(`Could not save your profile: ${error.message}`)
  return { user_id: data.user_id, ...normalizeProfile(data) }
}
