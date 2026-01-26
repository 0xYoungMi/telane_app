"use client"

import { createClient } from "@/lib/supabase/client"
import { User, Session } from "@supabase/supabase-js"
import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react"
import { useRouter } from "next/navigation"
import { resetAllZustandStores } from "@/stores/reset-stores"
import { setAuthSession } from "@/components/auth/auth-session"

type AuthContextType = {
    user: User | null
    loading: boolean
}

const AuthContext = createContext<AuthContextType>({
    user: null,
    loading: true,
})

export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null)
    const [loading, setLoading] = useState(true)
    const [supabase] = useState(() => createClient())
    const router = useRouter()
    const prevAuthedRef = useRef<boolean>(false)

    const handleAuthStateChange = useCallback((_event: string, session: Session | null) => {
        const hasUser = !!session?.user
        const wasAuthed = prevAuthedRef.current
        prevAuthedRef.current = hasUser

        setUser(session?.user ?? null)
        setAuthSession(session)
        setLoading(false)

        if (wasAuthed && !hasUser) {
            resetAllZustandStores()
            router.refresh()
        }
    }, [router])

    useEffect(() => {
        // Check for active session
        const checkSession = async () => {
            try {
                const { data: { session } } = await supabase.auth.getSession()
                const hasUser = !!session?.user
                prevAuthedRef.current = hasUser
                setUser(session?.user ?? null)
                setAuthSession(session)
            } catch (error) {
                console.error("Error checking auth session:", error)
                setUser(null)
                setAuthSession(null)
            } finally {
                setLoading(false)
            }
        }

        checkSession()

        // Listen for auth changes
        const { data: { subscription } } = supabase.auth.onAuthStateChange(handleAuthStateChange)

        return () => {
            subscription.unsubscribe()
        }
    }, [supabase, handleAuthStateChange])

    return (
        <AuthContext.Provider value={{ user, loading }}>
            {children}
        </AuthContext.Provider>
    )
}
