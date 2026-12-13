import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

let supabase = null
let supabaseConfigError = ''

if (!supabaseUrl || !supabaseAnonKey) {
  supabaseConfigError = 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in client/.env.local, then restart Vite.'
} else {
  try {
    new URL(supabaseUrl)
    supabase = createClient(supabaseUrl, supabaseAnonKey)
  } catch (error) {
    supabaseConfigError = `Supabase configuration is invalid: ${error.message}`
  }
}

export { supabase, supabaseConfigError }
