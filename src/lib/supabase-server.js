import { createServerClient } from '@supabase/ssr'
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { createMockClient, createMockServiceClient } from './supabase-mock'

export function createClient() {
  const cookieStore = cookies()

  try {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      throw new Error('Supabase URL or Anon Key is missing or empty.')
    }
    return createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) =>
                cookieStore.set(name, value, options)
              )
            } catch {}
          },
        },
      }
    )
  } catch (err) {
    console.warn('⚠️ Server-side Supabase client could not be initialized. Using mock client.')
    return createMockClient()
  }
}

export function createServiceClient() {
  try {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error('Supabase URL or Service Role Key is missing or empty.')
    }
    return createSupabaseJsClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    )
  } catch (err) {
    console.warn('⚠️ Server-side Supabase Service client could not be initialized. Using mock service client.')
    return createMockServiceClient()
  }
}

export async function getAuthContext() {
  const client = createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) {
    return { user: null, profile: null, supabase: createServiceClient() }
  }

  const supabase = createServiceClient()
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, nome, email, tipo, status')
    .eq('id', user.id)
    .single()

  return { user, profile: profile || null, supabase }
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
