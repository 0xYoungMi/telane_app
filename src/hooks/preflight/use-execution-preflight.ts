"use client"

import { useEffect, useState, useCallback } from "react"
import { useConnection } from "wagmi"
import { useOrgStore } from "@/stores/use-org-store"
import { hasBoundWallet } from "@/lib/api/org"
import { hasActivePasskey } from "@/lib/api/passkey"

const raw = process.env.NEXT_PUBLIC_TEMPO_CHAIN_IDS
if (!raw || raw.trim() === '') {
    throw new Error('Environment variable NEXT_PUBLIC_TEMPO_CHAIN_IDS is required')
}

const ids = raw
    .split(',')
    .map((id) => {
        const trimmed = id.trim()
        const num = Number(trimmed)
        if (!Number.isInteger(num) || num <= 0) {
            throw new Error(`Invalid chain ID "${trimmed}" in NEXT_PUBLIC_TEMPO_CHAIN_IDS`)
        }
        return num
    })

if (ids.length === 0) {
    throw new Error('NEXT_PUBLIC_TEMPO_CHAIN_IDS parsed to empty set')
}

export const PASSKEY_REQUIRED_CHAIN_IDS = new Set(ids)

interface ExecutionPreflightResult {
    loading: boolean
    checked: boolean
    wallet: {
        required: true
        satisfied: boolean | null
    }
    passkey: {
        required: boolean
        satisfied: boolean | null
    }
    refetch: () => Promise<void>
}

export function useExecutionPreflight(): ExecutionPreflightResult {
    const { currentOrgId } = useOrgStore()
    const { address, chainId } = useConnection()
    const [loading, setLoading] = useState(false)
    const [checked, setChecked] = useState(false)
    const [walletSatisfied, setWalletSatisfied] = useState<boolean | null>(null)
    const [passkeySatisfied, setPasskeySatisfied] = useState<boolean | null>(null)

    const passkeyRequired = chainId != null && PASSKEY_REQUIRED_CHAIN_IDS.has(chainId)

    const checkPreflight = useCallback(async () => {
        if (!currentOrgId || !address || !chainId) {
            setWalletSatisfied(null)
            setPasskeySatisfied(null)
            setChecked(true)
            setLoading(false)
            return
        }

        setLoading(true)

        try {
            // Check wallet binding
            const walletBound = await hasBoundWallet(currentOrgId, chainId, address)
            setWalletSatisfied(walletBound)

            // Check passkey (only for Tempo)
            if (passkeyRequired) {
                try {
                    const passkeyActive = await hasActivePasskey()
                    setPasskeySatisfied(passkeyActive)
                } catch (error) {
                    console.error("Error checking passkey status:", error)
                    setPasskeySatisfied(null)
                }
            } else {
                setPasskeySatisfied(true)
            }
        } catch (error) {
            console.error("Error checking execution preflight:", error)
            setWalletSatisfied(null)
            setPasskeySatisfied(null)
        } finally {
            setLoading(false)
            setChecked(true)
        }
    }, [currentOrgId, address, chainId, passkeyRequired])

    useEffect(() => {
        checkPreflight()
    }, [checkPreflight])

    const refetch = useCallback(async () => {
        await checkPreflight()
    }, [checkPreflight])

    return {
        loading,
        checked,
        wallet: {
            required: true,
            satisfied: walletSatisfied,
        },
        passkey: {
            required: passkeyRequired,
            satisfied: passkeySatisfied,
        },
        refetch,
    }
}
