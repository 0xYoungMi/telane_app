import type { Page } from "@playwright/test"
import { expect, test } from "@playwright/test"

export type AuthSession = {
    accessToken?: string
    refreshToken?: string
}

type SupabaseRefreshResponse = {
    access_token: string
    refresh_token: string
    token_type: string
    expires_in: number
    expires_at?: number
    user?: unknown
}

type InjectPayload = {
    storageKey: string
    session: {
        access_token: string
        refresh_token: string
        token_type: string
        expires_in: number
        expires_at: number
        user: unknown
    }
}

function getSupabaseUrl(): string | undefined {
    return process.env.E2E_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
}

function getSupabasePublishableKey(): string | undefined {
    return process.env.E2E_SUPABASE_PUBLISHABLE_API_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_API_KEY
}

export function getAuthSession(): AuthSession {
    return {
        accessToken: process.env.E2E_ACCESS_TOKEN,
        refreshToken: process.env.E2E_REFRESH_TOKEN,
    }
}

function getSupabaseStorageKey(): string | null {
    if (process.env.E2E_SUPABASE_STORAGE_KEY) {
        return process.env.E2E_SUPABASE_STORAGE_KEY
    }
    const supabaseUrl = getSupabaseUrl()
    if (!supabaseUrl) return null
    try {
        const hostname = new URL(supabaseUrl).hostname
        const projectRef = hostname.split(".")[0]
        if (!projectRef) return null
        return `sb-${projectRef}-auth-token`
    } catch {
        return null
    }
}

async function refreshSession(refreshToken: string): Promise<SupabaseRefreshResponse> {
    const supabaseUrl = getSupabaseUrl()
    const supabasePublishableKey = getSupabasePublishableKey()
    if (!supabaseUrl || !supabasePublishableKey) {
        throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_API_KEY for E2E auth refresh")
    }

    const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            apikey: supabasePublishableKey,
            Authorization: `Bearer ${supabasePublishableKey}`,
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
    })

    if (!response.ok) {
        const message = await response.text()
        throw new Error(`Failed to refresh E2E token: ${response.status} ${message}`)
    }

    return response.json() as Promise<SupabaseRefreshResponse>
}

async function buildInjectPayload(session: AuthSession): Promise<InjectPayload | null> {
    const storageKey = getSupabaseStorageKey()
    if (!storageKey) return null

    if (session.refreshToken) {
        try {
            const refreshed = await refreshSession(session.refreshToken)
            return {
                storageKey,
                session: {
                    access_token: refreshed.access_token,
                    refresh_token: refreshed.refresh_token,
                    token_type: refreshed.token_type,
                    expires_in: refreshed.expires_in,
                    expires_at: refreshed.expires_at ?? Math.floor(Date.now() / 1000) + refreshed.expires_in,
                    user: refreshed.user ?? null,
                },
            }
        } catch (error) {
            if (!session.accessToken) {
                throw error
            }
        }
    }

    if (session.accessToken) {
        return {
            storageKey,
            session: {
                access_token: session.accessToken,
                refresh_token: session.refreshToken ?? "",
                token_type: "bearer",
                expires_in: 3600,
                expires_at: Math.floor(Date.now() / 1000) + 3600,
                user: null,
            },
        }
    }

    return null
}

export async function injectAuthSession(page: Page, session = getAuthSession()): Promise<void> {
    const payload = await buildInjectPayload(session)
    if (!payload) return

    await page.addInitScript((injected: InjectPayload) => {
        localStorage.setItem(injected.storageKey, JSON.stringify(injected.session))
        localStorage.setItem("access_token", injected.session.access_token)
        localStorage.setItem("refresh_token", injected.session.refresh_token)
    }, payload)
}

export { test, expect }
