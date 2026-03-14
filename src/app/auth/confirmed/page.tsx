"use client"

import { useEffect, useMemo } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useAuth } from "@/components/auth/auth-provider"

type ConfirmState = "checking" | "success" | "error"

function getQueryError(searchParams: URLSearchParams): string | null {
    return searchParams.get("error_description") || searchParams.get("error") || null
}

function decodeHashError(): string | null {
    if (typeof window === "undefined") return null
    const rawHash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash
    if (!rawHash) return null
    const params = new URLSearchParams(rawHash)
    return params.get("error_description") || params.get("error") || null
}

function hasHashAuthCallback(): boolean {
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
}

export default function AuthConfirmedPage() {
    const { user, loading } = useAuth()
    const router = useRouter()
    const searchParams = useSearchParams()

    const queryError = useMemo(
        () => getQueryError(searchParams),
        [searchParams],
    )
    const hasAuthCallbackQuery =
        searchParams.has("code")
        || searchParams.has("token_hash")
        || searchParams.has("type")
        || searchParams.has("error")
        || searchParams.has("error_code")
    const hasAuthCallback = hasAuthCallbackQuery || hasHashAuthCallback()
    const hashError = decodeHashError()
    const errorText = queryError || hashError

    useEffect(() => {
        if (!hasAuthCallback) {
            router.replace("/login")
        }
    }, [hasAuthCallback, router])

    const state: ConfirmState = useMemo(() => {
        if (loading) return "checking"
        if (user) return "success"
        return "error"
    }, [loading, user])

    if (!hasAuthCallback) return null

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
                    {state === "checking" && (
                        <div className="space-y-2">
                            <p className="text-[13px] tempo-mono">Verifying confirmation link...</p>
                            <p className="tempo-text-body">Please wait. This usually takes a few seconds.</p>
                        </div>
                    )}

                    {state === "success" && (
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

                    {state === "error" && (
                        <div className="space-y-3">
                            <p className="text-[13px] tempo-mono text-destructive">Unable to verify this confirmation link.</p>
                            <p className="tempo-text-body">
                                {errorText || "The link is invalid, expired, or already used. Request a new verification email and try again."}
                            </p>
                            <Button
                                type="button"
                                variant="outline"
                                className="w-full h-9 tempo-btn-secondary tempo-text-action cursor-pointer"
                                onClick={() => router.replace("/login")}
                            >
                                Back to login
                            </Button>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
