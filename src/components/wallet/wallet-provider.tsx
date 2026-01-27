"use client"

import "@rainbow-me/rainbowkit/styles.css"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useEffect } from "react"
import { WagmiProvider, createConfig, http, injected } from "wagmi"
import { tempoModerato } from "wagmi/chains"
import { KeyManager, webAuthn } from "wagmi/tempo"
import { getAccessToken } from "@/components/auth/auth-session"
import { RainbowKitProvider } from "@rainbow-me/rainbowkit"
import { coinbaseWallet, metaMask, walletConnect } from "wagmi/connectors"
const passkeyStoragePrefix = 'passkey:'
const keyManagerBaseUrl = 'http://localhost:8000/passkeys'

type LocalPasskey = {
    credentialId: string
    publicKey: string
}

const extractCredentialId = (url: string) => {
    const match = url.match(/\/passkeys\/([^/?#]+)/)
    if (!match) return null
    const credentialId = decodeURIComponent(match[1])
    if (!credentialId || credentialId === 'challenge') return null
    return credentialId
}

const getPasskeyStorageKey = (credentialId: string) => `${passkeyStoragePrefix}${credentialId}`
const getPasskeyUrl = (credentialId: string) => `${keyManagerBaseUrl}/${credentialId}`

const safeJsonParse = (value: string) => {
    try {
        return JSON.parse(value) as Record<string, unknown>
    } catch {
        return null
    }
}

const authFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const headers = new Headers(init?.headers || {})
    const accessToken = getAccessToken()
    if (accessToken) {
        headers.set('Authorization', `Bearer ${accessToken}`)
    }

    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const url = typeof input === 'string'
        ? input
        : input instanceof Request
            ? input.url
            : input.toString()
    const credentialId = extractCredentialId(url)
    const isSetPublicKey = method === 'POST' && Boolean(credentialId)
    const isGetPublicKey = method === 'GET' && Boolean(credentialId)
    const body = typeof init?.body === 'string' ? init.body : null

    if (isGetPublicKey && credentialId && typeof window !== 'undefined') {
        const cachedRaw = localStorage.getItem(getPasskeyStorageKey(credentialId))
        const cached = cachedRaw ? (safeJsonParse(cachedRaw) as LocalPasskey | null) : null
        if (cached?.publicKey) {
            void authFetch(url, {
                method: 'POST',
                body: JSON.stringify({ publicKey: cached.publicKey }),
            })
            return new Response(JSON.stringify({ publicKey: cached.publicKey }), {
                status: 200,
                headers: {
                    'Content-Type': 'application/json',
                },
            })
        }
    }

    if (body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json')
    }

    if (isSetPublicKey && body && credentialId && typeof window !== 'undefined') {
        const parsedBody = safeJsonParse(body)
        const publicKey = parsedBody?.publicKey
        if (typeof publicKey === 'string') {
            localStorage.setItem(
                getPasskeyStorageKey(credentialId),
                JSON.stringify({ credentialId, publicKey } satisfies LocalPasskey)
            )
        }
    }

    const response = await fetch(input, { ...init, headers })

    if (isSetPublicKey && credentialId && response.ok && typeof window !== 'undefined') {
        localStorage.removeItem(getPasskeyStorageKey(credentialId))
    }

    return response
}

export const tempoConfig = createConfig({
    connectors: [
        webAuthn({
            grantAccessKey: true,
            keyManager: KeyManager.http(keyManagerBaseUrl, {
                fetch: authFetch,
            })
        }),
        injected(),
        metaMask(),
        coinbaseWallet(),
    ],
    multiInjectedProviderDiscovery: false,
    chains: [tempoModerato],
    transports: {
        [tempoModerato.id]: http(),
    },
})

declare module 'wagmi' {
    interface Register {
        config: typeof tempoConfig
    }
}


export const queryClient = new QueryClient()

export function WalletProvider({ children }: { children: React.ReactNode }) {
    // const queryClient = useMemo(() => new QueryClient(), [])
    useEffect(() => {
        if (typeof window === 'undefined') return
        const passkeyKeys: string[] = []
        for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index)
            if (key?.startsWith(passkeyStoragePrefix)) passkeyKeys.push(key)
        }

        passkeyKeys.forEach((key) => {
            const cached = localStorage.getItem(key)
            if (!cached) return
            try {
                const entry = JSON.parse(cached) as LocalPasskey
                if (!entry?.credentialId || !entry.publicKey) {
                    localStorage.removeItem(key)
                    return
                }
                void authFetch(getPasskeyUrl(entry.credentialId), {
                    method: 'POST',
                    body: JSON.stringify({ publicKey: entry.publicKey }),
                })
            } catch {
                localStorage.removeItem(key)
            }
        })
    }, [])

    return (
        <WagmiProvider config={tempoConfig}>
            <QueryClientProvider client={queryClient}>
                <RainbowKitProvider>
                    {children}
                </RainbowKitProvider>
            </QueryClientProvider>
        </WagmiProvider>
    )
}
