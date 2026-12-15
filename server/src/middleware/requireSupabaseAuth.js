const { verifySupabaseAccessToken } = require('../services/supabaseAuth');

async function requireSupabaseAuth(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'A valid sign-in session is required.' });
  }

  const { user, error } = await verifySupabaseAccessToken(match[1]);
  if (error) {
    return res.status(error.status).json({ error: error.message });
  }

  req.user = user;
  return next();
}

module.exports = requireSupabaseAuth;
