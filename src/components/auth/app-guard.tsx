"use client"

import { useEffect } from "react"
import { useRouter, usePathname } from "next/navigation"
import { useAuth } from "./auth-provider"

export function AppGuard({ children }: { children: React.ReactNode }) {
    const { user, loading } = useAuth()
    const router = useRouter()
    const pathname = usePathname()

    useEffect(() => {
        if (!loading) {
            // If not authenticated and not on login page, redirect to login
            if (!user && pathname !== "/login") {
                router.replace("/login")
            }

            // If authenticated and on login page, redirect to home
            if (user && pathname === "/login") {
                router.replace("/")
            }
        }
    }, [user, loading, pathname, router])

    // Show loading state while checking authentication
    if (loading) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-background">
                <div className="w-full max-w-[420px] px-6">
                    <div className="tempo-border rounded-xl px-5 py-4 bg-background">
                        <div className="text-[11px] uppercase tracking-wide tempo-muted">Session</div>
                        <div className="text-[13px] font-semibold tempo-mono mt-1">Verifying session</div>
                        <div className="mt-3 space-y-2">
                            <div className="h-2 w-40 rounded-sm bg-muted" />
                            <div className="h-2 w-56 rounded-sm bg-muted" />
                        </div>
                    </div>
                </div>
            </div>
        )
    }

    // If not authenticated and not on login page, don't render children (will redirect)
    if (!user && pathname !== "/login") {
        return null
    }

    // If authenticated and on login page, don't render children (will redirect)
    if (user && pathname === "/login") {
        return null
    }

    // Otherwise, render children
    return <>{children}</>
}
