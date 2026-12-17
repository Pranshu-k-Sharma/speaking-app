const DEVELOPMENT_API_URL = 'http://localhost:5000'

export function getApiBaseUrl() {
  const configuredUrl = import.meta.env.VITE_API_URL?.trim()
  if (configuredUrl) return configuredUrl.replace(/\/+$/, '')
  if (import.meta.env.DEV) return DEVELOPMENT_API_URL
  throw new Error('VITE_API_URL must be set to the deployed backend URL.')
}
