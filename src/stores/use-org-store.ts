import { useSyncExternalStore, useEffect, useCallback } from 'react'
import { createUserOrgStore } from './org-store'
import { registerStoreForReset } from './reset-stores'
import { useAuth } from '@/components/auth/auth-provider'
import { fetchOrganizations, Organization, createOrganization, CreateOrganizationPayload } from '@/lib/api/org'

// 模块级单例
let globalOrgStore: ReturnType<typeof createUserOrgStore> | null = null
let currentUserId: string | null = null

export const useOrgStore = () => {
    const { user, loading: authLoading } = useAuth()

    // 确保 store 已初始化（基于 user.id）
    useEffect(() => {
        // Auth not ready or no user: cleanup
        if (authLoading || !user) {
            return
        }

        const userId = user.id

        // 如果用户变化或首次初始化，创建新 store
        if (userId !== currentUserId) {
            // 清理旧 store
            globalOrgStore = null

            // 创建新的用户特定 store
            const newStore = createUserOrgStore(userId)
            globalOrgStore = newStore
            currentUserId = userId

            // 注册全局重置
            registerStoreForReset(() => {
                newStore?.getState().clearCurrentOrgId()
                newStore?.getState().clearOrganizations()
            })
        }
    }, [authLoading, user])

    // 使用 useSyncExternalStore 订阅 store 状态
    const currentOrgId = useSyncExternalStore(
        (callback) => {
            if (!globalOrgStore) return () => { }
            return globalOrgStore.subscribe(callback)
        },
        () => globalOrgStore?.getState().currentOrgId,
        () => undefined
    )

    const organizations = useSyncExternalStore(
        (callback) => {
            if (!globalOrgStore) return () => { }
            return globalOrgStore.subscribe(callback)
        },
        () => globalOrgStore?.getState().organizations,
        () => []
    )

    const organizationsLoaded = useSyncExternalStore(
        (callback) => {
            if (!globalOrgStore) return () => { }
            return globalOrgStore.subscribe(callback)
        },
        () => globalOrgStore?.getState().organizationsLoaded,
        () => false
    )

    // 暴露 setCurrentOrgId / clearCurrentOrgId
    const setCurrentOrgId = (orgId: string) => {
        if (globalOrgStore) {
            globalOrgStore.getState().setCurrentOrgId(orgId)
        }
    }

    const clearCurrentOrgId = () => {
        if (globalOrgStore) {
            globalOrgStore.getState().clearCurrentOrgId()
        }
    }

    // 添加 organizations 相关方法
    const setOrganizations = (orgs: Organization[]) => {
        if (globalOrgStore) {
            globalOrgStore.getState().setOrganizations(orgs)
        }
    }

    const setOrganizationsLoaded = (loaded: boolean) => {
        if (globalOrgStore) {
            globalOrgStore.getState().setOrganizationsLoaded(loaded)
        }
    }

    // 确保 organizations 已加载
    const ensureOrganizationsLoaded = useCallback(async () => {
        if (!globalOrgStore || organizationsLoaded) {
            return
        }

        try {
            const orgs = await fetchOrganizations()
            setOrganizations(orgs)
            setOrganizationsLoaded(true)
        } catch (error) {
            console.error('Failed to load organizations:', error)
            setOrganizations([])
        }
    }, [organizationsLoaded])

    // 强制刷新 organizations
    const refreshOrganizations = useCallback(async () => {
        if (!globalOrgStore) {
            return
        }

        try {
            const orgs = await fetchOrganizations()
            setOrganizations(orgs)
            setOrganizationsLoaded(true)
        } catch (error) {
            console.error('Failed to refresh organizations:', error)
        }
    }, [])

    // 统一的创建组织流程
    const createAndSetOrganization = useCallback(async (payload: CreateOrganizationPayload): Promise<Organization> => {
        try {
            // 1. 调用 API 创建组织
            const newOrg = await createOrganization(payload)

            // 2. 刷新组织列表
            await refreshOrganizations()

            // 3. 设置当前组织 ID
            setCurrentOrgId(newOrg.id)

            return newOrg
        } catch (error) {
            console.error('Failed to create organization:', error)
            throw error
        }
    }, [refreshOrganizations, setCurrentOrgId])

    return {
        currentOrgId,
        organizations,
        organizationsLoaded,
        setCurrentOrgId,
        clearCurrentOrgId,
        ensureOrganizationsLoaded,
        refreshOrganizations,
        createAndSetOrganization
    }
}
