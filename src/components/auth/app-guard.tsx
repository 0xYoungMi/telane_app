"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter, usePathname } from "next/navigation"
import { useAuth } from "./auth-provider"
import { useOrgStore } from "@/stores/use-org-store"
import { useRequestStore } from "@/stores/use-request-store"
import { OnboardingModal } from "@/components/onboarding/onboarding-modal"

export function AppGuard({ children }: { children: React.ReactNode }) {
    const { user, loading } = useAuth()
    const { organizations, refreshOrganizations } = useOrgStore()
    const { requests, refreshRequests } = useRequestStore()
    const router = useRouter()
    const pathname = usePathname()
    const lastBackgroundSyncAtRef = useRef<number>(0)
    const autoRedirectedToJoinRef = useRef<boolean>(false)
    const [isBootstrapping, setIsBootstrapping] = useState(false)
    const bootstrappedUserIdRef = useRef<string | null>(null)
    const [bootstrappedUserId, setBootstrappedUserId] = useState<string | null>(null)

    const organizationCount = organizations?.length ?? 0
    const requestCount = requests?.length ?? 0
    const shouldRedirectToJoinRequests =
        !!user
        && !isBootstrapping
        && organizationCount === 0
        && requestCount > 0
        && pathname !== "/join-requests"
    const shouldShowOnboarding =
        !!user
        && !isBootstrapping
        && organizationCount === 0
        && requestCount === 0
        && pathname !== "/login"
    const shouldBlockForInitialBootstrap =
        !!user
        && pathname !== "/login"
        && bootstrappedUserId !== user.id

    useEffect(() => {
        if (loading) return
        if (!user || pathname === "/login") {
            setIsBootstrapping(false)
            bootstrappedUserIdRef.current = null
            setBootstrappedUserId(null)
            return
        }

        if (bootstrappedUserIdRef.current === user.id) return

        let cancelled = false
        setIsBootstrapping(true)
        void Promise.all([
            refreshOrganizations(),
            refreshRequests(),
        ]).finally(() => {
            bootstrappedUserIdRef.current = user.id
            setBootstrappedUserId(user.id)
            if (!cancelled) {
                setIsBootstrapping(false)
            }
        })

        return () => {
            cancelled = true
        }
    }, [
        loading,
        user,
        pathname,
        refreshOrganizations,
        refreshRequests,
    ])

    useEffect(() => {
        if (loading || !user) return
        if (pathname === "/login") return

        let inFlight = false
        const COOLDOWN_MS = 20_000

        const syncOrgAndRequests = async () => {
            if (inFlight) return
            inFlight = true
            try {
                await Promise.all([
                    refreshOrganizations(),
                    refreshRequests(),
                ])
            } finally {
                inFlight = false
            }
        }

        const handleVisibilityChange = () => {
            if (document.visibilityState !== "visible") return

            const now = Date.now()
            if (now - lastBackgroundSyncAtRef.current < COOLDOWN_MS) return
            lastBackgroundSyncAtRef.current = now
            void syncOrgAndRequests()
        }

        document.addEventListener("visibilitychange", handleVisibilityChange)

        return () => {
            document.removeEventListener("visibilitychange", handleVisibilityChange)
        }
    }, [loading, user, pathname, refreshOrganizations, refreshRequests])

    useEffect(() => {
        if (pathname !== "/join-requests") {
            autoRedirectedToJoinRef.current = false
        }
    }, [pathname])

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
                autoRedirectedToJoinRef.current = true
                router.replace("/join-requests")
            }
            if (
                autoRedirectedToJoinRef.current
                && !!user
                && !isBootstrapping
                && organizationCount > 0
                && pathname === "/join-requests"
            ) {
                autoRedirectedToJoinRef.current = false
                router.replace("/")
            }
        }
    }, [user, loading, pathname, router, shouldRedirectToJoinRequests, isBootstrapping, organizationCount])

    // Show loading state while checking authentication or bootstrapping app data
    if (loading || isBootstrapping || shouldBlockForInitialBootstrap) {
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
    if (shouldShowOnboarding) {
        return (
            <OnboardingModal
                open
                onClose={() => { }}
                onFinished={async () => {
                    await Promise.all([
                        refreshOrganizations(),
                        refreshRequests(),
                    ])
                }}
            />
        )
    }

    // Otherwise, render children
    return <>{children}</>
}
