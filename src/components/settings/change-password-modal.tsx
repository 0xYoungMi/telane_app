"use client"

import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { createClient } from "@/lib/supabase/client"
import { getFriendlyAuthError, isStrongPassword } from "@/lib/auth/errors"
import { useAuth } from "@/components/auth/auth-provider"

type ChangePasswordModalProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    onUpdated?: () => void
}

export function ChangePasswordModal({ open, onOpenChange, onUpdated }: ChangePasswordModalProps) {
    const supabase = createClient()
    const { user } = useAuth()
    const [currentPassword, setCurrentPassword] = useState("")
    const [password, setPassword] = useState("")
    const [confirmPassword, setConfirmPassword] = useState("")
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const validationError = useMemo(() => {
        if (!currentPassword) return "Please enter your current password."
        if (!password || !confirmPassword) return "Please fill in both password fields."
        if (!isStrongPassword(password)) {
            return "Password must be at least 8 characters and include lowercase, uppercase, and a number."
        }
        if (password !== confirmPassword) return "Passwords do not match."
        return null
    }, [currentPassword, password, confirmPassword])

    const reset = () => {
        setCurrentPassword("")
        setPassword("")
        setConfirmPassword("")
        setError(null)
        setIsSubmitting(false)
    }

    const handleClose = () => {
        if (isSubmitting) return
        reset()
        onOpenChange(false)
    }

    const handleSubmit = async () => {
        if (validationError || isSubmitting) return
        setIsSubmitting(true)
        setError(null)
        try {
            if (!user?.email) {
                setError("Unable to verify account email. Please sign in again.")
                return
            }

            const { error: verifyError } = await supabase.auth.signInWithPassword({
                email: user.email,
                password: currentPassword,
            })
            if (verifyError) {
                setError("Current password is incorrect.")
                return
            }

            const { error: updateError } = await supabase.auth.updateUser({ password })
            if (updateError) {
                setError(getFriendlyAuthError(updateError.message))
                return
            }
            reset()
            onOpenChange(false)
            onUpdated?.()
        } catch {
            setError("Failed to update password. Please try again.")
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (!next) {
                    handleClose()
                    return
                }
                onOpenChange(true)
            }}
        >
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Reset password</DialogTitle>
                <DialogDescription className="sr-only">
                    Change account password for email sign-in.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Change Password</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Change your account password for email sign-in.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6 space-y-4">
                            <div>
                                <div className="tempo-text-field-label">Current Password</div>
                                <Input
                                    value={currentPassword}
                                    onChange={(event) => setCurrentPassword(event.target.value)}
                                    type="password"
                                    placeholder="••••••••"
                                    className="h-9 mt-2 text-[13px] shadow-none"
                                    disabled={isSubmitting}
                                />
                            </div>
                            <div>
                                <div className="tempo-text-field-label">New Password</div>
                                <Input
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                    type="password"
                                    placeholder="••••••••"
                                    className="h-9 mt-2 text-[13px] shadow-none"
                                    disabled={isSubmitting}
                                />
                            </div>
                            <div>
                                <div className="tempo-text-field-label">Confirm Password</div>
                                <Input
                                    value={confirmPassword}
                                    onChange={(event) => setConfirmPassword(event.target.value)}
                                    type="password"
                                    placeholder="••••••••"
                                    className="h-9 mt-2 text-[13px] shadow-none"
                                    disabled={isSubmitting}
                                />
                            </div>
                            {validationError ? <p className="text-[12px] text-destructive">{validationError}</p> : null}
                            {error ? <p className="text-[12px] text-destructive">{error}</p> : null}
                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex justify-end gap-3 w-full">
                            <Button
                                variant="ghost"
                                onClick={handleClose}
                                disabled={isSubmitting}
                                className="h-8 px-3 tempo-text-action hover:bg-muted/50 cursor-pointer"
                            >
                                Cancel
                            </Button>
                            <Button
                                onClick={() => void handleSubmit()}
                                disabled={Boolean(validationError) || isSubmitting}
                                className="h-8 px-3 tempo-btn-primary tempo-text-action cursor-pointer"
                            >
                                {isSubmitting ? "Updating..." : "Update Password"}
                            </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
