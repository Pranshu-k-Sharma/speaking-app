import { useState } from 'react'

function AuthPage({ supabase }) {
  const [isSignUp, setIsSignUp] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (isSignUp && !displayName.trim()) {
      setError('Enter a display name.')
      return
    }
    setIsSubmitting(true)

    try {
      if (isSignUp) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: displayName.trim() },
            emailRedirectTo: window.location.origin,
          },
        })
        if (signUpError) throw signUpError
        if (!data.session) {
          setNotice('Check your email for a confirmation link, then sign in.')
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
        if (signInError) throw signInError
      }
    } catch (authError) {
      setError(authError.message || 'Authentication failed. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleGoogleSignIn() {
    setError('')
    setNotice('')
    setIsSubmitting(true)
    try {
      const { error: googleError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      })
      if (googleError) throw googleError
    } catch (authError) {
      setError(authError.message || 'Could not sign in with Google. Please try again.')
      setIsSubmitting(false)
    }
  }

  function changeMode() {
    setIsSignUp((current) => !current)
    setError('')
    setNotice('')
  }

  return (
    <section className="auth-panel" aria-labelledby="auth-title">
      <p className="eyebrow">{isSignUp ? 'CREATE YOUR ACCOUNT' : 'WELCOME BACK'}</p>
      <h1 id="auth-title">{isSignUp ? 'Start your practice space.' : 'Sign in to your practice space.'}</h1>
      <p className="auth-copy">Your rooms and session summaries are private to your account.</p>

      <button
        className="google-auth-button"
        disabled={isSubmitting}
        onClick={handleGoogleSignIn}
        type="button"
      >
        <span className="google-auth-mark" aria-hidden="true">G</span>
        {isSubmitting ? 'Connecting to Google...' : 'Continue with Google'}
      </button>
      <div className="auth-divider"><span>or continue with email</span></div>

      <form className="auth-form" onSubmit={handleSubmit}>
        {isSignUp && (
          <label className="field">
            <span className="field-label">Display name</span>
            <input
              autoComplete="name"
              maxLength={80}
              onChange={(event) => setDisplayName(event.target.value)}
              required
              value={displayName}
            />
          </label>
        )}
        <label className="field">
          <span className="field-label">Email</span>
          <input
            autoComplete="email"
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
        </label>
        <label className="field">
          <span className="field-label">Password</span>
          <input
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            minLength={6}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </label>
        {error && <p className="speech-error" role="alert">{error}</p>}
        {notice && <p className="auth-notice" role="status">{notice}</p>}
        <button className="create-button auth-submit" disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Please wait...' : isSignUp ? 'Create account' : 'Sign in'}
          {!isSubmitting && <span aria-hidden="true">↗</span>}
        </button>
      </form>

      <p className="auth-switch">
        {isSignUp ? 'Already have an account?' : 'New to Say Hello?'}
        <button type="button" onClick={changeMode}>
          {isSignUp ? 'Sign in' : 'Create an account'}
        </button>
      </p>
    </section>
  )
}

export default AuthPage
