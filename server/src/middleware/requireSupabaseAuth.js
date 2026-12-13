async function requireSupabaseAuth(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'A valid sign-in session is required.' });
  }

  const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseAnonKey) {
    return res.status(503).json({ error: 'Server authentication is not configured.' });
  }

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabaseAnonKey,
        authorization: `Bearer ${match[1]}`,
      },
      signal: AbortSignal.timeout(5000),
    });

    if (response.status === 401 || response.status === 403) {
      return res.status(401).json({ error: 'A valid sign-in session is required.' });
    }

    if (!response.ok) {
      console.error(`Supabase auth verification failed with status ${response.status}.`);
      return res.status(503).json({ error: 'Sign-in verification is temporarily unavailable.' });
    }

    const user = await response.json();
    if (typeof user?.id !== 'string' || !user.id) {
      return res.status(401).json({ error: 'A valid sign-in session is required.' });
    }

    req.user = { id: user.id };
    return next();
  } catch (error) {
    console.error('Supabase auth verification request failed:', error.name || 'unknown error');
    return res.status(503).json({ error: 'Sign-in verification is temporarily unavailable.' });
  }
}

module.exports = requireSupabaseAuth;
