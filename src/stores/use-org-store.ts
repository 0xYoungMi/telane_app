import { useSyncExternalStore, useEffect, useCallback, useMemo } from 'react'
import { createUserOrgStore } from './org-store'
import { registerStoreForReset } from './reset-stores'
import { useAuth } from '@/components/auth/auth-provider'
import { fetchOrganizations, ensureOrganizations, Organization } from '@/lib/api/org'
import dayjs from 'dayjs'

const EMPTY_ORGS: Organization[] = []

// 模块级单例
let globalOrgStore: ReturnType<typeof createUserOrgStore> | null = null
let currentUserId: string | null = null
let refreshInFlight: Promise<void> | null = null
let refreshInFlightUserId: string | null = null

const getOrCreateOrgStore = (userId: string) => {
    if (!globalOrgStore || currentUserId !== userId) {
        globalOrgStore = createUserOrgStore(userId)
        currentUserId = userId
        refreshInFlight = null
        refreshInFlightUserId = null
    }

    return globalOrgStore
}

export const useOrgStore = () => {
    const { user, loading: authLoading } = useAuth()

    const activeStore = useMemo(() => {
        if (authLoading || !user) {
            return null
        }

        return getOrCreateOrgStore(user.id)
    }, [authLoading, user])

    useEffect(() => {
        if (!activeStore) return

        registerStoreForReset(() => {
            activeStore.getState().clearCurrentOrgId()
            activeStore.getState().clearOrganizations()
        })
    }, [activeStore])

    // 使用 useSyncExternalStore 订阅 store 状态
    const currentOrgId = useSyncExternalStore(
        (callback) => {
            if (!activeStore) return () => { }
            return activeStore.subscribe(callback)
        },
        () => activeStore?.getState().currentOrgId,
        () => undefined
    )

    const organizations = useSyncExternalStore(
        (callback) => {
            if (!activeStore) return () => { }
            return activeStore.subscribe(callback)
        },
        () => activeStore?.getState().organizations ?? EMPTY_ORGS,
        () => EMPTY_ORGS
    )

    const organizationsLoaded = useSyncExternalStore(
        (callback) => {
            if (!activeStore) return () => { }
            return activeStore.subscribe(callback)
        },
        () => activeStore?.getState().organizationsLoaded,
        () => false
    )

    // 暴露 setCurrentOrgId / clearCurrentOrgId
    const setCurrentOrgId = useCallback((orgId: string) => {
        if (activeStore) {
            activeStore.getState().setCurrentOrgId(orgId)
        }
    }, [activeStore])

    const clearCurrentOrgId = useCallback(() => {
        if (activeStore) {
            activeStore.getState().clearCurrentOrgId()
        }
    }, [activeStore])

    // 添加 organizations 相关方法
    const setOrganizations = useCallback((orgs: Organization[]) => {
        if (activeStore) {
            activeStore.getState().setOrganizations(orgs)
        }
    }, [activeStore])

    const setOrganizationsLoaded = useCallback((loaded: boolean) => {
        if (activeStore) {
            activeStore.getState().setOrganizationsLoaded(loaded)
        }
    }, [activeStore])

    // // 确保 organizations 已加载
    // const ensureOrganizationsLoaded = useCallback(async () => {
    //     if (!activeStore || organizationsLoaded) {
    //         return
    //     }

    //     try {
    //         const orgs = await ensureOrganizations()
    //         setOrganizations(orgs)
    //         setOrganizationsLoaded(true)
    //     } catch (error) {
    //         console.error('Failed to ensure organizations:', error)
    //         setOrganizationsLoaded(true)
    //         throw error
    //     }
    // }, [activeStore, organizationsLoaded, setOrganizations, setOrganizationsLoaded])

    // 强制刷新 organizations
    const refreshOrganizations = useCallback(async () => {
        if (!activeStore || !user) {
            return
        }

        if (refreshInFlight && refreshInFlightUserId === user.id) {
            return refreshInFlight
        }

        refreshInFlightUserId = user.id
        refreshInFlight = (async () => {
            try {
                const orgs = await fetchOrganizations()
                const sortedOrgs = orgs.sort((a, b) => dayjs(a.created_at).isBefore(dayjs(b.created_at)) ? 1 : -1)
                setOrganizations(sortedOrgs)

                const state = activeStore.getState()
                const currentSelectedOrgId = state.currentOrgId

                if (sortedOrgs.length === 0) {
                    if (currentSelectedOrgId) {
                        state.clearCurrentOrgId()
                    }
                } else {
                    const hasCurrentOrg = !!currentSelectedOrgId
                        && sortedOrgs.some((org) => org.id === currentSelectedOrgId)

                    if (!hasCurrentOrg) {
                        state.setCurrentOrgId(sortedOrgs[0].id)
                    }
                }
            } catch (error) {
                console.error('Failed to refresh organizations:', error)
            } finally {
                setOrganizationsLoaded(true)
                if (refreshInFlightUserId === user.id) {
                    refreshInFlight = null
                    refreshInFlightUserId = null
                }
            }
        })()

        return refreshInFlight
    }, [activeStore, setOrganizations, setOrganizationsLoaded, user])

    return {
        currentOrgId,
        organizations,
        organizationsLoaded,
        setCurrentOrgId,
        clearCurrentOrgId,
        // ensureOrganizationsLoaded,
        refreshOrganizations
    }
}
