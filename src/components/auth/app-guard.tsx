"use client"

import { useEffect, useMemo } from "react"
import { useRouter, usePathname } from "next/navigation"
import { useAuth } from "./auth-provider"
import { useOrgStore } from "@/stores/use-org-store"
import { useRequestStore } from "@/stores/use-request-store"

export function AppGuard({ children }: { children: React.ReactNode }) {
    const { user, loading } = useAuth()
    const { organizations, organizationsLoaded, refreshOrganizations } = useOrgStore()
    const { requests, requestsLoaded, refreshRequests } = useRequestStore()
    const router = useRouter()
    const pathname = usePathname()
    const hasBootstrapData = useMemo(() => {
        if (!user) return true
        return organizationsLoaded && requestsLoaded
    }, [user, organizationsLoaded, requestsLoaded])

    const organizationCount = organizations?.length ?? 0
    const requestCount = requests?.length ?? 0
    const shouldRedirectToJoinRequests =
        !!user
        && hasBootstrapData
        && organizationCount === 0
        && requestCount > 0
        && pathname !== "/join-requests"

    useEffect(() => {
        if (loading || !user) return
        if (pathname === "/login") return
        if (hasBootstrapData) return

        void Promise.all([
            refreshOrganizations(),
            refreshRequests(),
        ])
    }, [
        loading,
        user,
        pathname,
        hasBootstrapData,
        refreshOrganizations,
        refreshRequests,
    ])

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

            if (shouldRedirectToJoinRequests) {
                router.replace("/join-requests")
            }
        }
    }, [user, loading, pathname, router, shouldRedirectToJoinRequests])

    // Show loading state while checking authentication or bootstrapping app data
    if (loading || (user && pathname !== "/login" && !hasBootstrapData)) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-background">
                <div className="w-full max-w-[420px] px-6">
                    <div className="tempo-border rounded-xl px-5 py-4 bg-background">
                        <div className="text-[11px] uppercase tracking-wide tempo-muted">Session</div>
                        <div className="text-[13px] font-semibold tempo-mono mt-1">
                            {loading ? "Verifying session" : "Syncing workspace"}
                        </div>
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

    // Prevent flash of home content before global redirect to /join-requests.
    if (shouldRedirectToJoinRequests) {
        return null
    }

    // Otherwise, render children
    return <>{children}</>
}
