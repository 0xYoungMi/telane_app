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
                <div className="text-center">
                    <h2 className="text-xl font-medium mb-2">Loading...</h2>
                    <p className="text-muted-foreground">Please wait while we verify your session</p>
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
