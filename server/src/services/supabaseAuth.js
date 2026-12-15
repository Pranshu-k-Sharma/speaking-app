async function verifySupabaseAccessToken(accessToken) {
  if (typeof accessToken !== 'string' || !accessToken.trim()) {
    return {
      error: {
        status: 401,
        code: 'AUTH_REQUIRED',
        message: 'A valid sign-in session is required.',
      },
    };
  }

  const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseAnonKey) {
    return {
      error: {
        status: 503,
        code: 'AUTH_UNAVAILABLE',
        message: 'Server authentication is not configured.',
      },
    };
  }

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabaseAnonKey,
        authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(5000),
    });

    if (response.status === 401 || response.status === 403) {
      return {
        error: {
          status: 401,
          code: 'AUTH_REQUIRED',
          message: 'A valid sign-in session is required.',
        },
      };
    }

    if (!response.ok) {
      console.error(`Supabase auth verification failed with status ${response.status}.`);
      return {
        error: {
          status: 503,
          code: 'AUTH_UNAVAILABLE',
          message: 'Sign-in verification is temporarily unavailable.',
        },
      };
    }

    const user = await response.json();
    if (typeof user?.id !== 'string' || !user.id) {
      return {
        error: {
          status: 401,
          code: 'AUTH_REQUIRED',
          message: 'A valid sign-in session is required.',
        },
      };
    };

    return { user: { id: user.id } };
  } catch (error) {
    console.error('Supabase auth verification request failed:', error.name || 'unknown error');
    return {
      error: {
        status: 503,
        code: 'AUTH_UNAVAILABLE',
        message: 'Sign-in verification is temporarily unavailable.',
      },
    };
  }
}

module.exports = { verifySupabaseAccessToken };
