"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { useConnection } from 'wagmi'
import { useConnectModal } from '@rainbow-me/rainbowkit'
const loginSchema = z.object({
    email: z.string().email("Please enter a valid email address"),
    password: z.string().min(6, "Password must be at least 6 characters"),
})

type LoginFormValues = z.infer<typeof loginSchema>

export default function LoginPage() {
    const router = useRouter()
    const [loading, setLoading] = useState(false)
    const [oauthLoading, setOauthLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const supabase = createClient()
    const { address, isConnected } = useConnection()
    const { openConnectModal } = useConnectModal()
    const [web3LoginRequested, setWeb3LoginRequested] = useState(false)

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

        try {
            const { error } = await supabase.auth.signInWithPassword({
                email: data.email,
                password: data.password,
            })

            if (error) {
                setError("Invalid login credentials. Please try again.")
                return
            }

            router.replace("/")
        } catch {
            setError("An error occurred during login. Please try again.")
        } finally {
            setLoading(false)
        }
    }

    async function handleOAuthLogin() {
        setError(null)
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

    useEffect(() => {
        if (!web3LoginRequested || !isConnected || !address) {
            return
        }

        const runWeb3Login = async () => {
            try {
                const { error } = await supabase.auth.signInWithWeb3({
                    chain: 'ethereum',
                    statement: 'I accept the Terms of Service at https://payrun.com',
                })
                if (error) {
                    console.error(error)
                    return
                }
                router.replace("/")
            } catch (err) {
                console.error(err)
            } finally {
                setWeb3LoginRequested(false)
            }
        }

        runWeb3Login()
    }, [web3LoginRequested, isConnected, address, supabase, router])

    async function handleWeb3Login() {
        setError(null)
        try {
            setWeb3LoginRequested(true)
            // 1. 没连钱包 → 打开 RainbowKit
            if (!isConnected || !address) {
                openConnectModal?.()
            }
            return
        } catch (err) {
            console.error(err)
        }
    }

    return (
        <div className="flex min-h-screen items-center justify-center bg-background">
            <Card className="w-full max-w-[420px] tempo-popover shadow-none gap-0">
                <CardHeader className="px-6 pb-3">
                    <CardTitle className="text-[18px] font-semibold tracking-tight tempo-mono">Sign in</CardTitle>
                    <CardDescription className="tempo-text-body">
                        Use your email to access Payrun.
                    </CardDescription>
                </CardHeader>
                <CardContent className="px-6 pt-4 tempo-t-border rounded-t-xl">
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
                            <div className="pt-2 space-y-2">
                                <Button type="submit" className="w-full h-9 tempo-btn-primary tempo-text-action" disabled={loading}>
                                    {loading ? "Logging in..." : "Login"}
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
