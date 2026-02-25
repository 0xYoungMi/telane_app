import { useSyncExternalStore, useEffect, useCallback, useMemo } from 'react'
import { createOrgBillingStore, BillingSnapshot } from './billing-store'
import { useOrgStore } from './use-org-store'
import { registerStoreForReset } from './reset-stores'
import { fetchOrgBillingSnapshot } from '@/lib/api/org'

// Module-level singleton to maintain state across re-renders
let globalBillingStore: ReturnType<typeof createOrgBillingStore> | null = null
let activeOrgId: string | null = null
let refreshInFlight: Promise<void> | null = null
let refreshInFlightOrgId: string | null = null
let autoRefreshedOrgId: string | null = null

const getOrCreateBillingStore = (orgId: string) => {
    if (!globalBillingStore || activeOrgId !== orgId) {
        globalBillingStore = createOrgBillingStore()
        activeOrgId = orgId
        refreshInFlight = null
        refreshInFlightOrgId = null
    }

    return globalBillingStore
}

export const useBillingStore = () => {
    const { currentOrgId, organizations } = useOrgStore()
    const orgs = organizations ?? []
    const isCurrentOrgValid = !!currentOrgId && orgs.some((org) => org.id === currentOrgId)

    const activeStore = useMemo(() => {
        if (!currentOrgId || !isCurrentOrgValid) {
            return null
        }

        return getOrCreateBillingStore(currentOrgId)
    }, [currentOrgId, isCurrentOrgValid])

    const refreshBilling = useCallback(async () => {
        if (!activeStore || !currentOrgId) {
            return
        }

        if (refreshInFlight && refreshInFlightOrgId === currentOrgId) {
            return refreshInFlight
        }

        refreshInFlightOrgId = currentOrgId
        refreshInFlight = (async () => {
            try {
                // Fetch from backend
                const snapshot = await fetchOrgBillingSnapshot(currentOrgId)

                // Update store
                activeStore.getState().setBillingSnapshot(snapshot)
                activeStore.getState().setBillingLoaded(true)
                activeStore.getState().setError(undefined)
            } catch (err: unknown) {
                // Check if error has status property (like our HttpError classes)
                const status = typeof err === 'object' && err !== null && 'status' in err
                    ? (err as { status: unknown }).status
                    : undefined

                // 401/403: Throw to let global handler (if any) or caller handle it
                if (status === 401 || status === 403) {
                    throw err
                }

                // Other errors: Record in store AND set loaded=true
                console.error('Failed to refresh billing:', err)
                const message = (err instanceof Error) ? err.message : 'Failed to fetch billing'
                activeStore.getState().setError(message)
                activeStore.getState().setBillingLoaded(true)
            } finally {
                if (refreshInFlightOrgId === currentOrgId) {
                    refreshInFlight = null
                    refreshInFlightOrgId = null
                }
            }
        })()

        return refreshInFlight
    }, [activeStore, currentOrgId])

    useEffect(() => {
        if (!activeStore) return

        registerStoreForReset(() => {
            activeStore.getState().clearBilling()
            autoRefreshedOrgId = null
        })
    }, [activeStore])


    useEffect(() => {
        if (!currentOrgId || !isCurrentOrgValid || !activeStore) {
            autoRefreshedOrgId = null
            return
        }

        if (autoRefreshedOrgId !== currentOrgId) {
            autoRefreshedOrgId = currentOrgId
            activeStore.getState().clearBilling()
            void refreshBilling()
        }
    }, [currentOrgId, isCurrentOrgValid, activeStore, refreshBilling])


    const billingSnapshot = useSyncExternalStore(
        (callback) => {
            if (!activeStore) return () => { }
            return activeStore.subscribe(callback)
        },
        () => activeStore?.getState().billingSnapshot ?? null,
        () => null
    )

    const billingLoaded = useSyncExternalStore(
        (callback) => {
            if (!activeStore) return () => { }
            return activeStore.subscribe(callback)
        },
        () => activeStore?.getState().billingLoaded ?? false,
        () => false
    )

    const error = useSyncExternalStore(
        (callback) => {
            if (!activeStore) return () => { }
            return activeStore.subscribe(callback)
        },
        () => activeStore?.getState().error,
        () => undefined
    )

    // Actions
    const setBillingSnapshot = useCallback((snapshot: BillingSnapshot) => {
        if (activeStore) {
            activeStore.getState().setBillingSnapshot(snapshot)
        }
    }, [activeStore])


    const setBillingLoaded = useCallback((loaded: boolean) => {
        if (activeStore) {
            activeStore.getState().setBillingLoaded(loaded)
        }
    }, [activeStore])


    const clearBilling = useCallback(() => {
        if (activeStore) {
            activeStore.getState().clearBilling()
        }
    }, [activeStore])




    const ensureBillingLoaded = useCallback(async () => {
        if (!activeStore || !currentOrgId) {
            return
        }

        if (activeStore.getState().billingLoaded) {
            return
        }

        await refreshBilling()
    }, [activeStore, currentOrgId, refreshBilling])

    // Auto-load logic could be placed here if desired, 
    // but requirement only specified "ensureBillingLoaded" and "refreshBilling" behavior.
    // The requirement "currentOrgId is empty: billingSnapshot = null" is handled by activeStore being null
    // and the selectors returning default values.

    return {
        billingSnapshot,
        billingLoaded,
        error,
        refreshBilling,
        ensureBillingLoaded,
        clearBilling,
        setBillingSnapshot,
        setBillingLoaded
    }
}
