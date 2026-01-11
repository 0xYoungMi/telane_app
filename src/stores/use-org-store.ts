import { useSyncExternalStore, useEffect } from 'react'
import { createUserOrgStore } from './org-store'
import { registerStoreForReset } from './reset-stores'
import { useAuth } from '@/components/auth/auth-provider'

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
            })
        }
    }, [authLoading, user])

    // 使用 useSyncExternalStore 订阅 currentOrgId
    const currentOrgId = useSyncExternalStore(
        (callback) => {
            if (!globalOrgStore) return () => { }
            return globalOrgStore.subscribe(callback)
        },
        () => globalOrgStore?.getState().currentOrgId,
        () => undefined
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

    return {
        currentOrgId,
        setCurrentOrgId,
        clearCurrentOrgId,
    }
}
