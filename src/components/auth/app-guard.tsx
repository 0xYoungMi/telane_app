"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter, usePathname, useSearchParams } from "next/navigation"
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
    const searchParams = useSearchParams()
    const lastBackgroundSyncAtRef = useRef<number>(0)
    const autoRedirectedToJoinRef = useRef<boolean>(false)
    const [isBootstrapping, setIsBootstrapping] = useState(false)
    const [mountedAtMs] = useState<number>(() => Date.now())
    const bootstrappedUserIdRef = useRef<string | null>(null)
    const [bootstrappedUserId, setBootstrappedUserId] = useState<string | null>(null)
    const [hasAuthCallbackHash, setHasAuthCallbackHash] = useState<boolean>(() => {
        if (typeof window === "undefined") return false
        const hash = window.location.hash.toLowerCase()
        return (
            hash.includes("access_token=")
            || hash.includes("refresh_token=")
            || hash.includes("token_hash=")
            || hash.includes("type=signup")
            || hash.includes("error=")
            || hash.includes("error_description=")
        )
    })
    const isLoginPath = pathname === "/login"
    const isAuthConfirmedPath = pathname === "/auth/confirmed"
    const isResetPasswordPath = pathname === "/auth/reset-password"
    const confirmedAtRaw = user?.email_confirmed_at
    const confirmedAtMs = confirmedAtRaw ? new Date(confirmedAtRaw).getTime() : NaN
    const isRecentlyEmailConfirmed =
        Number.isFinite(confirmedAtMs)
        && mountedAtMs - confirmedAtMs <= 30 * 60 * 1000
    const hasAuthCallbackQuery =
        isAuthConfirmedPath
        && (
            searchParams.has("code")
            || searchParams.has("token_hash")
            || searchParams.has("type")
            || searchParams.has("error")
            || searchParams.has("error_code")
        )
    const canAccessPublicPath =
        isLoginPath
        || isResetPasswordPath
        || (
            isAuthConfirmedPath
            && (hasAuthCallbackQuery || hasAuthCallbackHash || isRecentlyEmailConfirmed)
        )

    const organizationCount = organizations?.length ?? 0
    const requestCount = requests?.length ?? 0
    const shouldRedirectToJoinRequests =
        !!user
        && !isBootstrapping
        && organizationCount === 0
        && requestCount > 0
        && pathname !== "/join-requests"
        && !isAuthConfirmedPath
        && !isResetPasswordPath
    const shouldShowOnboarding =
        !!user
        && !isBootstrapping
        && organizationCount === 0
        && requestCount === 0
        && !isLoginPath
        && !isAuthConfirmedPath
        && !isResetPasswordPath
    const shouldBlockForInitialBootstrap =
        !!user
        && !isLoginPath
        && !isAuthConfirmedPath
        && !isResetPasswordPath
        && bootstrappedUserId !== user.id

    useEffect(() => {
        if (!isAuthConfirmedPath) {
            setHasAuthCallbackHash(false)
            return
        }
        const hash = typeof window !== "undefined" ? window.location.hash.toLowerCase() : ""
        const hasMarker =
            hash.includes("access_token=")
            || hash.includes("refresh_token=")
            || hash.includes("token_hash=")
            || hash.includes("type=signup")
            || hash.includes("error=")
            || hash.includes("error_description=")
        setHasAuthCallbackHash(hasMarker)
    }, [isAuthConfirmedPath, pathname])

    useEffect(() => {
        if (loading) return
        if (!user || isLoginPath || isAuthConfirmedPath || isResetPasswordPath) {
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
        isLoginPath,
        isAuthConfirmedPath,
        isResetPasswordPath,
        refreshOrganizations,
        refreshRequests,
    ])

    useEffect(() => {
        if (loading || !user) return
        if (isLoginPath || isAuthConfirmedPath || isResetPasswordPath) return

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
    }, [loading, user, pathname, refreshOrganizations, refreshRequests, isLoginPath, isAuthConfirmedPath, isResetPasswordPath])

    useEffect(() => {
        if (pathname !== "/join-requests") {
            autoRedirectedToJoinRef.current = false
        }
    }, [pathname])

    useEffect(() => {
        if (!loading) {
            if (isAuthConfirmedPath && !hasAuthCallbackQuery && !hasAuthCallbackHash && !isRecentlyEmailConfirmed) {
                router.replace(user ? "/" : "/login")
            }

            // If not authenticated and not on login page, redirect to login
            if (!user && !canAccessPublicPath) {
                router.replace("/login")
            }

            // If authenticated and on login page, redirect to home
            if (user && isLoginPath) {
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
    }, [user, loading, pathname, router, shouldRedirectToJoinRequests, isBootstrapping, organizationCount, canAccessPublicPath, isLoginPath, isAuthConfirmedPath, hasAuthCallbackQuery, hasAuthCallbackHash, isRecentlyEmailConfirmed])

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
    if (!user && !canAccessPublicPath) {
        return null
    }

    // If authenticated and on login page, don't render children (will redirect)
    if (user && isLoginPath) {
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
