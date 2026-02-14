import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_API_KEY || ''
let browserClient: SupabaseClient | null = null

export const createClient = () => {
    if (browserClient) return browserClient

    browserClient = createSupabaseClient(supabaseUrl, supabasePublishableKey)
    return browserClient
}
