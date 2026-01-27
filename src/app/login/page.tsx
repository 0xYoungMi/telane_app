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
            <Card className="w-full max-w-md">
                <CardHeader>
                    <CardTitle className="text-2xl">Login to Payrun</CardTitle>
                    <CardDescription>Enter your credentials to access your account</CardDescription>
                </CardHeader>
                <CardContent>
                    <Form {...form}>
                        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                            <FormField
                                control={form.control}
                                name="email"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Email</FormLabel>
                                        <FormControl>
                                            <Input placeholder="your.email@example.com" {...field} />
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
                                        <FormLabel>Password</FormLabel>
                                        <FormControl>
                                            <Input type="password" placeholder="••••••••" {...field} />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            {error && (
                                <div className="text-sm font-medium text-destructive">{error}</div>
                            )}
                            <Button type="submit" className="w-full" disabled={loading}>
                                {loading ? "Logging in..." : "Login"}
                            </Button>
                        </form>
                    </Form>
                    <div className="mt-6 space-y-3">
                        <Button
                            type="button"
                            variant="outline"
                            className="w-full"
                            onClick={handleOAuthLogin}
                            disabled={oauthLoading}
                        >
                            {oauthLoading ? "Connecting to Google..." : "Sign in with Google"}
                        </Button>
                        {/* <Button type="button" variant="outline" className="w-full" onClick={handleWeb3Login}>
                            Sign in with Wallet
                        </Button> */}
                    </div>
                </CardContent>
            </Card>
        </div>
    )
}
