"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useAuth } from "@/components/auth/auth-provider"

const EMAIL_CONFIRM_SUCCESS_WINDOW_MS = 30 * 60 * 1000

export default function AuthConfirmedPage() {
    const { user, loading } = useAuth()
    const router = useRouter()
    const [mountedAtMs] = useState<number>(() => Date.now())
    const isRecentlyConfirmed = useMemo(() => {
        const confirmedAtRaw = user?.email_confirmed_at
        if (!confirmedAtRaw) return false
        const confirmedAtMs = new Date(confirmedAtRaw).getTime()
        if (!Number.isFinite(confirmedAtMs)) return false
        return mountedAtMs - confirmedAtMs <= EMAIL_CONFIRM_SUCCESS_WINDOW_MS
    }, [user?.email_confirmed_at, mountedAtMs])

    useEffect(() => {
        if (loading) return
        if (isRecentlyConfirmed) return
        router.replace(user ? "/" : "/login")
    }, [loading, isRecentlyConfirmed, user, router])

    if (!loading && !isRecentlyConfirmed) return null

    return (
        <div className="flex min-h-screen items-center justify-center bg-background px-4">
            <Card className="w-full max-w-[420px] tempo-popover shadow-none gap-0">
                <CardHeader className="px-6 pb-3">
                    <CardTitle className="text-[18px] font-semibold tracking-tight tempo-mono">Email confirmation</CardTitle>
                    <CardDescription className="tempo-text-body">
                        Finalizing your account verification.
                    </CardDescription>
                </CardHeader>
                <CardContent className="px-6 py-5 tempo-t-border rounded-t-xl space-y-4">
                    {loading && (
                        <div className="space-y-2">
                            <p className="text-[13px] tempo-mono">Verifying confirmation link...</p>
                            <p className="tempo-text-body">Please wait. This usually takes a few seconds.</p>
                        </div>
                    )}

                    {!loading && isRecentlyConfirmed && (
                        <div className="space-y-3">
                            <p className="text-[13px] tempo-mono tempo-status-success">Email confirmed successfully.</p>
                            <p className="tempo-text-body">
                                Your session is active now. Continue to enter your workspace.
                            </p>
                            <Button
                                type="button"
                                className="w-full h-9 tempo-btn-primary tempo-text-action cursor-pointer"
                                onClick={() => router.replace("/")}
                            >
                                Continue
                            </Button>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
