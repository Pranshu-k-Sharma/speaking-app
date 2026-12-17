const PROFILE_CACHE_TTL_MS = 90_000;
const DEFAULT_PUBLIC_PROFILE = Object.freeze({
  username: 'Guest',
  avatar_key: 'sunrise',
});
// Keep the database constraint, client catalog, and server allowlist in sync.
const avatarKeys = new Set([
  'sunrise',
  'orbit',
  'sprout',
  'comet',
  'wave',
  'ember',
  'cloud',
  'leaf',
  'moon',
  'spark',
  'tide',
  'bloom',
  'av01',
  'av02',
  'av03',
  'av04',
  'av05',
  'av06',
  'av07',
  'av08',
  'av09',
  'av10',
  'av11',
  'av12',
  'av13',
  'av14',
  'av15',
  'av16',
  'av17',
  'av18',
  'av19',
  'av20',
  'av21',
  'av22',
  'av23',
  'av24',
  'av25',
  'av26',
  'av27',
  'av28',
]);
const profileCache = new Map();

function fallbackProfile() {
  return { ...DEFAULT_PUBLIC_PROFILE };
}

function cacheProfile(userId, profile) {
  const cachedProfile = {
    username: profile.username,
    avatar_key: profile.avatar_key,
  };
  profileCache.set(userId, {
    profile: cachedProfile,
    expiresAt: Date.now() + PROFILE_CACHE_TTL_MS,
  });
  return { ...cachedProfile };
}

async function getPublicProfile(userId, accessToken) {
  if (typeof userId !== 'string' || !userId || typeof accessToken !== 'string' || !accessToken) {
    return fallbackProfile();
  }

  const now = Date.now();
  for (const [cachedUserId, entry] of profileCache) {
    if (entry.expiresAt <= now) profileCache.delete(cachedUserId);
  }
  const cachedEntry = profileCache.get(userId);
  if (cachedEntry) return { ...cachedEntry.profile };

  const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseAnonKey) return cacheProfile(userId, DEFAULT_PUBLIC_PROFILE);

  try {
    const profileUrl = new URL(`${supabaseUrl}/rest/v1/public_profiles`);
    profileUrl.searchParams.set('select', 'username,avatar_key');
    profileUrl.searchParams.set('user_id', `eq.${userId}`);

    const response = await fetch(profileUrl, {
      headers: {
        apikey: supabaseAnonKey,
        authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) {
      console.warn(`Supabase public profile lookup failed with status ${response.status}.`);
      return cacheProfile(userId, DEFAULT_PUBLIC_PROFILE);
    }

    const profiles = await response.json();
    const profile = Array.isArray(profiles) ? profiles[0] : null;
    if (
      typeof profile?.username !== 'string'
      || !/^[A-Za-z0-9_]{3,20}$/.test(profile.username)
      || !avatarKeys.has(profile.avatar_key)
    ) {
      return cacheProfile(userId, DEFAULT_PUBLIC_PROFILE);
    }

    return cacheProfile(userId, profile);
  } catch (error) {
    console.warn(`Supabase public profile lookup failed: ${error.name || 'unknown error'}.`);
    return cacheProfile(userId, DEFAULT_PUBLIC_PROFILE);
  }
}

module.exports = { DEFAULT_PUBLIC_PROFILE, getPublicProfile };
