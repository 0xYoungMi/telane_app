import type { Session } from "@supabase/supabase-js"

let currentSession: Session | null = null

export const setAuthSession = (session: Session | null) => {
    currentSession = session
}

export const getAuthSession = () => currentSession

export const getAccessToken = () => currentSession?.access_token ?? null
