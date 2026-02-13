import { useSyncExternalStore, useEffect, useCallback, useMemo } from 'react'
import { createUserRequestStore } from './request-store'
import { registerStoreForReset } from './reset-stores'
import { useAuth } from '@/components/auth/auth-provider'
import { listMyJoinRequests, JoinRequestResponse } from '@/lib/api/org'
import dayjs from 'dayjs'

let globalRequestStore: ReturnType<typeof createUserRequestStore> | null = null
let currentUserId: string | null = null
let refreshInFlight: Promise<void> | null = null
let refreshInFlightUserId: string | null = null

const getOrCreateRequestStore = (userId: string) => {
    if (!globalRequestStore || currentUserId !== userId) {
        globalRequestStore = createUserRequestStore(userId)
        currentUserId = userId
        refreshInFlight = null
        refreshInFlightUserId = null
    }

    return globalRequestStore
}

async function fetchAllMyJoinRequests(): Promise<JoinRequestResponse[]> {
    const result: JoinRequestResponse[] = []
    let cursorCreatedAt: string | undefined
    let cursorId: string | undefined

    while (true) {
        const res = await listMyJoinRequests({
            limit: 200,
            cursorCreatedAt,
            cursorId,
        })

        result.push(...res.items)

        if (!res.hasMore || !res.nextCursorCreatedAt || !res.nextCursorId) {
            break
        }

        cursorCreatedAt = res.nextCursorCreatedAt
        cursorId = res.nextCursorId
    }

    return result
}

export const useRequestStore = () => {
    const { user, loading: authLoading } = useAuth()

    const activeStore = useMemo(() => {
        if (authLoading || !user) {
            return null
        }

        return getOrCreateRequestStore(user.id)
    }, [authLoading, user])

    useEffect(() => {
        if (!activeStore) return

        registerStoreForReset(() => {
            activeStore.getState().clearRequests()
        })
    }, [activeStore])

    const requests = useSyncExternalStore(
        (callback) => {
            if (!activeStore) return () => { }
            return activeStore.subscribe(callback)
        },
        () => activeStore?.getState().requests,
        () => [],
    )

    const requestsLoaded = useSyncExternalStore(
        (callback) => {
            if (!activeStore) return () => { }
            return activeStore.subscribe(callback)
        },
        () => activeStore?.getState().requestsLoaded,
        () => false,
    )

    const setRequests = useCallback((items: JoinRequestResponse[]) => {
        if (activeStore) {
            activeStore.getState().setRequests(items)
        }
    }, [activeStore])

    const setRequestsLoaded = useCallback((loaded: boolean) => {
        if (activeStore) {
            activeStore.getState().setRequestsLoaded(loaded)
        }
    }, [activeStore])

    const ensureRequestsLoaded = useCallback(async () => {
        if (!activeStore || requestsLoaded) {
            return
        }

        try {
            const items = await fetchAllMyJoinRequests()
            const sortedItems = items.sort((a, b) => dayjs(a.createdAt).isBefore(dayjs(b.createdAt)) ? 1 : -1)
            setRequests(sortedItems)
            setRequestsLoaded(true)
        } catch (error) {
            console.error('Failed to ensure join requests:', error)
            throw error
        }
    }, [activeStore, requestsLoaded, setRequests, setRequestsLoaded])

    const refreshRequests = useCallback(async () => {
        if (!activeStore || !user) {
            return
        }

        if (refreshInFlight && refreshInFlightUserId === user.id) {
            return refreshInFlight
        }

        refreshInFlightUserId = user.id
        refreshInFlight = (async () => {
            try {
                const items = await fetchAllMyJoinRequests()
                const sortedItems = items.sort((a, b) => dayjs(a.createdAt).isBefore(dayjs(b.createdAt)) ? 1 : -1)
                setRequests(sortedItems)
                setRequestsLoaded(true)
            } catch (error) {
                console.error('Failed to refresh join requests:', error)
            } finally {
                if (refreshInFlightUserId === user.id) {
                    refreshInFlight = null
                    refreshInFlightUserId = null
                }
            }
        })()

        return refreshInFlight
    }, [activeStore, setRequests, setRequestsLoaded, user])

    useEffect(() => {
        if (!user || !activeStore || requestsLoaded) {
            return
        }

        refreshRequests()
    }, [user, activeStore, requestsLoaded, refreshRequests])

    return {
        requests,
        requestsLoaded,
        ensureRequestsLoaded,
        refreshRequests,
    }
}
