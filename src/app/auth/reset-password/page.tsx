"use client"

import { useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/components/auth/auth-provider"
import { getFriendlyAuthError, isStrongPassword } from "@/lib/auth/errors"

function hasHashAuthCallback(): boolean {
    if (typeof window === "undefined") return false
    const hash = window.location.hash.toLowerCase()
    return (
        hash.includes("access_token=")
        || hash.includes("refresh_token=")
        || hash.includes("token_hash=")
        || hash.includes("type=recovery")
        || hash.includes("error=")
        || hash.includes("error_description=")
    )
}

export default function ResetPasswordPage() {
    const supabase = createClient()
    const router = useRouter()
    const searchParams = useSearchParams()
    const { user } = useAuth()
    const authSiteUrl = process.env.NEXT_PUBLIC_AUTH_SITE_URL?.trim()

    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [confirmPassword, setConfirmPassword] = useState("")
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const [passwordUpdated, setPasswordUpdated] = useState(false)

    const hasCallbackQuery =
        searchParams.has("code")
        || searchParams.has("token_hash")
        || searchParams.has("type")
        || searchParams.has("error")
        || searchParams.has("error_code")
    const hasCallbackHash = hasHashAuthCallback()
    const canSetPassword = Boolean(user) || hasCallbackQuery || hasCallbackHash

    const title = canSetPassword ? "Reset password" : "Forgot password"
    const description = canSetPassword
        ? "Set a new password for your account."
        : "Enter your email to receive a password reset link."

    const canSubmitEmail = useMemo(() => /\S+@\S+\.\S+/.test(email), [email])
    const passwordValidationError = useMemo(() => {
        if (!canSetPassword) return null
        if (passwordUpdated) return null
        if (!password || !confirmPassword) return null
        if (password !== confirmPassword) return "Passwords do not match."
        if (!isStrongPassword(password)) return "Password must be at least 8 characters and include lowercase, uppercase, and a number."
        return null
    }, [canSetPassword, passwordUpdated, password, confirmPassword])

    const canSubmitPasswordUpdate =
        canSetPassword
        && !passwordUpdated
        && Boolean(password)
        && Boolean(confirmPassword)
        && password === confirmPassword
        && isStrongPassword(password)

    const handleRequestReset = async () => {
        if (!canSubmitEmail || submitting) return
        setSubmitting(true)
        setError(null)
        setNotice(null)
        try {
            const redirectTo = authSiteUrl
                ? `${authSiteUrl.replace(/\/+$/, "")}/auth/reset-password`
                : `${window.location.origin}/auth/reset-password`

            const { error: requestError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo })
            if (requestError) {
                setError(getFriendlyAuthError(requestError.message))
                return
            }
            setNotice("If an account exists, a reset link has been sent to your email.")
        } catch {
            setError("Failed to request password reset. Please try again.")
        } finally {
            setSubmitting(false)
        }
    }

    const handleUpdatePassword = async () => {
        if (passwordValidationError || submitting) return
        setSubmitting(true)
        setError(null)
        setNotice(null)
        try {
            const { error: updateError } = await supabase.auth.updateUser({ password })
            if (updateError) {
                setError(getFriendlyAuthError(updateError.message))
                return
            }
            setPasswordUpdated(true)
            setNotice("Password updated successfully.")
            setPassword("")
            setConfirmPassword("")
        } catch {
            setError("Failed to update password. Please try again.")
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <div className="flex min-h-screen items-center justify-center bg-background px-4">
            <Card className="w-full max-w-[420px] tempo-popover shadow-none gap-0">
                <CardHeader className="px-6 pb-3">
                    <CardTitle className="text-[18px] font-semibold tracking-tight tempo-mono">{title}</CardTitle>
                    <CardDescription className="tempo-text-body">{description}</CardDescription>
                </CardHeader>
                <CardContent className="px-6 pt-5 pb-6 tempo-t-border rounded-t-xl">
                    {!canSetPassword ? (
                        <div className="space-y-3">
                            <div>
                                <div className="tempo-text-field-label">Email</div>
                                <Input
                                    value={email}
                                    onChange={(event) => setEmail(event.target.value)}
                                    placeholder="your.email@example.com"
                                    className="h-9 mt-2 text-[13px] tempo-border shadow-none"
                                    disabled={submitting}
                                />
                            </div>
                            {error ? <p className="text-[12px] font-medium text-destructive">{error}</p> : null}
                            {notice ? <p className="text-[12px] font-medium tempo-status-success">{notice}</p> : null}
                            <div className="pt-1 space-y-2">
                                <Button
                                    type="button"
                                    className="w-full h-9 tempo-btn-primary tempo-text-action cursor-pointer"
                                    onClick={() => void handleRequestReset()}
                                    disabled={!canSubmitEmail || submitting}
                                >
                                    {submitting ? "Sending..." : "Send reset link"}
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="w-full h-9 tempo-btn-secondary tempo-text-action cursor-pointer"
                                    onClick={() => router.replace("/login")}
                                    disabled={submitting}
                                >
                                    Back to login
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            <div>
                                <div className="tempo-text-field-label">New Password</div>
                                <Input
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                    type="password"
                                    placeholder="••••••••"
                                    className="h-9 mt-2 text-[13px] tempo-border shadow-none"
                                    disabled={submitting}
                                />
                            </div>
                            <div>
                                <div className="tempo-text-field-label">Confirm Password</div>
                                <Input
                                    value={confirmPassword}
                                    onChange={(event) => setConfirmPassword(event.target.value)}
                                    type="password"
                                    placeholder="••••••••"
                                    className="h-9 mt-2 text-[13px] tempo-border shadow-none"
                                    disabled={submitting}
                                />
                            </div>
                            {passwordValidationError ? (
                                <p className="text-[12px] font-medium text-destructive">{passwordValidationError}</p>
                            ) : null}
                            {error ? <p className="text-[12px] font-medium text-destructive">{error}</p> : null}
                            {notice ? <p className="text-[12px] font-medium tempo-status-success">{notice}</p> : null}
                            <div className="pt-1 space-y-2">
                                <Button
                                    type="button"
                                    className="w-full h-9 tempo-btn-primary tempo-text-action cursor-pointer"
                                    onClick={() => void handleUpdatePassword()}
                                    disabled={!canSubmitPasswordUpdate || submitting}
                                >
                                    {submitting ? "Updating..." : "Update password"}
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="w-full h-9 tempo-btn-secondary tempo-text-action cursor-pointer"
                                    onClick={() => router.replace(user ? "/" : "/login")}
                                >
                                    {passwordUpdated ? "Continue" : "Back"}
                                </Button>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
