"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"

const loginSchema = z.object({
    email: z.string().email("Please enter a valid email address"),
    password: z.string().min(1, "Password is required"),
})

type LoginFormValues = z.infer<typeof loginSchema>
type AuthMode = "login" | "signup"

function getFriendlyAuthError(message?: string): string {
    const text = (message || "").toLowerCase()
    if (text.includes("over_email_send_rate_limit")) return "Too many emails were sent. Please wait a few minutes and try again."
    if (text.includes("email rate limit exceeded")) return "Too many emails were sent. Please wait a few minutes and try again."
    if (text.includes("invalid login credentials")) return "Invalid email or password."
    if (text.includes("email not confirmed")) return "Please verify your email before signing in."
    if (text.includes("already registered")) return "This email is already registered. Try signing in."
    if (
        text.includes("password should be")
        || text.includes("password should contain")
        || text.includes("password must")
        || text.includes("password")
    ) {
        return "Password must be at least 8 characters and include lowercase, uppercase, and a number."
    }
    return message || "Authentication failed. Please try again."
}

export default function LoginPage() {
    const router = useRouter()
    const [loading, setLoading] = useState(false)
    const [oauthLoading, setOauthLoading] = useState(false)
    const [mode, setMode] = useState<AuthMode>("login")
    const [error, setError] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const supabase = createClient()
    const authSiteUrl = process.env.NEXT_PUBLIC_AUTH_SITE_URL?.trim()

    const form = useForm<LoginFormValues>({
        resolver: zodResolver(loginSchema),
        defaultValues: {
            email: "",
            password: "",
        },
    })

    async function onSubmit(data: LoginFormValues) {
        setLoading(true)
        setError(null)
        setNotice(null)

        try {
            if (mode === "login") {
                const { error } = await supabase.auth.signInWithPassword({
                    email: data.email,
                    password: data.password,
                })

                if (error) {
                    setError(getFriendlyAuthError(error.message))
                    return
                }
                router.replace("/")
                return
            }

            const { data: signUpData, error } = await supabase.auth.signUp({
                email: data.email,
                password: data.password,
                options: {
                    emailRedirectTo:
                        authSiteUrl
                            ? `${authSiteUrl.replace(/\/+$/, "")}/auth/confirmed`
                            : (typeof window !== "undefined"
                                ? `${window.location.origin}/auth/confirmed`
                                : undefined),
                },
            })

            if (error) {
                setError(getFriendlyAuthError(error.message))
                return
            }

            if (signUpData.session) {
                router.replace("/")
                return
            }

            setNotice("Registration successful. Please check your email for the confirmation link.")
            setMode("login")
            form.reset({ email: data.email, password: "" })
        } catch {
            setError("An unexpected error occurred. Please try again.")
        } finally {
            setLoading(false)
        }
    }

    async function handleOAuthLogin() {
        setError(null)
        setNotice(null)
        setOauthLoading(true)
        try {
            const { error } = await supabase.auth.signInWithOAuth({ provider: "google" })
            if (error) {
                console.error(error)
                setOauthLoading(false)
                return
            }
        } catch (err) {
            console.error(err)
            setOauthLoading(false)
        }
    }

    return (
        <div className="flex min-h-screen items-center justify-center bg-background">
            <Card className="w-full max-w-[420px] tempo-popover shadow-none gap-0">
                <CardHeader className="px-6 pb-3">
                    <CardTitle className="text-[18px] font-semibold tracking-tight tempo-mono">Sign in</CardTitle>
                    <CardDescription className="tempo-text-body">
                        Use your email to sign in or create a new account.
                    </CardDescription>
                </CardHeader>
                <CardContent className="px-6 pt-4 tempo-t-border rounded-t-xl">
                    <div role="tablist" aria-label="Email auth mode" className="mb-4 flex items-center gap-4 tempo-b-border pb-2">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={mode === "login"}
                            onClick={() => {
                                setMode("login")
                                setError(null)
                                setNotice(null)
                            }}
                            className={`relative h-7 px-0 tempo-text-action cursor-pointer transition-colors ${mode === "login" ? "tempo-mono text-foreground" : "tempo-muted hover:text-foreground"}`}
                            disabled={loading || oauthLoading}
                        >
                            Sign in
                            {mode === "login" && <span className="absolute inset-x-0 -bottom-[9px] h-px bg-[var(--tempo-fg)]" />}
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={mode === "signup"}
                            onClick={() => {
                                setMode("signup")
                                setError(null)
                                setNotice(null)
                            }}
                            className={`relative h-7 px-0 tempo-text-action cursor-pointer transition-colors ${mode === "signup" ? "tempo-mono text-foreground" : "tempo-muted hover:text-foreground"}`}
                            disabled={loading || oauthLoading}
                        >
                            Sign up
                            {mode === "signup" && <span className="absolute inset-x-0 -bottom-[9px] h-px bg-[var(--tempo-fg)]" />}
                        </button>
                    </div>
                    <Form {...form}>
                        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
                            <FormField
                                control={form.control}
                                name="email"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="tempo-text-field-label">Email</FormLabel>
                                        <FormControl>
                                            <Input className="h-9 text-[13px] tempo-border shadow-none" placeholder="your.email@example.com" {...field} />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            <FormField
                                control={form.control}
                                name="password"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="tempo-text-field-label">Password</FormLabel>
                                        <FormControl>
                                            <Input className="h-9 text-[13px] tempo-border shadow-none" type="password" placeholder="••••••••" {...field} />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            {error && (
                                <div className="text-[12px] font-medium text-destructive">{error}</div>
                            )}
                            {notice && (
                                <div className="text-[12px] font-medium tempo-status-success">{notice}</div>
                            )}
                            <div className="pt-2 space-y-2">
                                <Button type="submit" className="w-full h-9 tempo-btn-primary tempo-text-action" disabled={loading}>
                                    {loading
                                        ? (mode === "login" ? "Signing in..." : "Creating account...")
                                        : (mode === "login" ? "Sign in" : "Sign up")}
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="w-full h-9 tempo-btn-secondary tempo-text-action"
                                    onClick={handleOAuthLogin}
                                    disabled={oauthLoading}
                                >
                                    {oauthLoading ? "Connecting to Google..." : "Sign in with Google"}
                                </Button>
                            </div>
                        </form>
                    </Form>
                    {/* <Button type="button" variant="outline" className="w-full" onClick={handleWeb3Login}>
                        Sign in with Wallet
                    </Button> */}
                </CardContent>
            </Card>
        </div>
    )
}
