import { createConfig, http } from "wagmi"
import { KeyManager, webAuthn } from "wagmi/tempo"
import { getAccessToken } from "../auth/auth-session"
import { tempoModerato } from "wagmi/chains"


export const passkeyStoragePrefix = 'passkey:'
export const keyManagerBaseUrl = `${process.env.NEXT_PUBLIC_API_BASE_URL}/passkeys`

export type LocalPasskey = {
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

const safeJsonParse = (value: string) => {
    try {
        return JSON.parse(value) as Record<string, unknown>
    } catch {
        return null
    }
}

export const authFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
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
        if (cached?.publicKey && typeof cached.publicKey === 'string') {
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

    if (isGetPublicKey && credentialId && response.ok && typeof window !== 'undefined') {
        try {
            const payload = await response.clone().json()
            const publicKey = payload?.publicKey
            if (typeof publicKey === 'string') {
                localStorage.setItem(
                    getPasskeyStorageKey(credentialId),
                    JSON.stringify({ credentialId, publicKey } satisfies LocalPasskey)
                )
            }
        } catch {
            // ignore parse failures
        }
    }

    return response
}

export const tempoConfig = createConfig({
    connectors: [
        webAuthn({
            // grantAccessKey: true,
            keyManager: KeyManager.http(keyManagerBaseUrl, {
                fetch: authFetch,
            })
        })
    ],
    multiInjectedProviderDiscovery: false,
    chains: [tempoModerato],
    transports: {
        [tempoModerato.id]: http(),
    },
})

