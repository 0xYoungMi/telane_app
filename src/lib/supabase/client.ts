import { createClient as createSupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_API_KEY || ''

export const createClient = () => {
    return createSupabaseClient(supabaseUrl, supabasePublishableKey)
}
