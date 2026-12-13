import { supabase } from './supabaseClient.js'

const apiBaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const signInAgainMessage = 'Your session has expired. Please sign in again.'

export async function authenticatedApiFetch(path, options = {}) {
  if (!supabase) {
    throw new Error(signInAgainMessage)
  }

  const { data, error } = await supabase.auth.getSession()
  const accessToken = data?.session?.access_token
  if (error || !accessToken) {
    throw new Error(signInAgainMessage)
  }

  const headers = new Headers(options.headers)
  headers.set('Authorization', `Bearer ${accessToken}`)

  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers,
  })

  if (response.status === 401) {
    throw new Error(signInAgainMessage)
  }

  return response
}

export async function createLiveToken({ language, level }) {
  const response = await authenticatedApiFetch('/api/live/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language, level }),
  })
  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.error || 'A Live session token could not be created. Please try again.')
  }
  if (typeof data.token !== 'string' || !data.token) {
    throw new Error('The server did not return a Live session token.')
  }
  if (typeof data.model !== 'string' || !data.model) {
    throw new Error('The server did not return a Live model name.')
  }

  if (typeof data.leaseId !== 'string' || !data.leaseId) {
    throw new Error('The server did not return a Live session lease ID.')
  }

  return { token: data.token, model: data.model, leaseId: data.leaseId }
}

export async function releaseLiveSession(leaseId, { keepalive = false } = {}) {
  const response = await authenticatedApiFetch('/api/live/session/end', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ leaseId }),
    keepalive,
  })

  if (!response.ok) {
    const data = await response.json()
    throw new Error(data.error || 'The Live session quota lease could not be released.')
  }
}
