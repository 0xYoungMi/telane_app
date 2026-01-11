import { useEffect, useState } from 'react'
import { createUserOrgStore, registerStoreForReset } from './org-store'
import { createClient } from '@/lib/supabase/client'

let orgStore: ReturnType<typeof createUserOrgStore> | null = null

export const useOrgStore = () => {
    const [currentOrgId, setCurrentOrgIdState] = useState<string | undefined>(undefined)

    useEffect(() => {
        const initializeStore = async () => {
            const supabase = createClient()
            const { data: { session } } = await supabase.auth.getSession()

            if (!session?.user?.id) {
                return
            }

            const userId = session.user.id

            // Create user-specific store
            orgStore = createUserOrgStore(userId)

            // Register for global reset
            registerStoreForReset(() => {
                orgStore?.getState().clearCurrentOrgId()
            })

            // Initialize state from store
            setCurrentOrgIdState(orgStore.getState().currentOrgId)

            // Subscribe to store changes
            const unsubscribe = orgStore.subscribe((state) => {
                setCurrentOrgIdState(state.currentOrgId)
            })

            return unsubscribe
        }

        const cleanup = initializeStore()

        return () => {
            cleanup.then(unsubscribe => {
                if (unsubscribe) unsubscribe()
            })
        }
    }, [])

    return {
        setCurrentOrgId: (orgId: string) => {
            if (orgStore) {
                orgStore.getState().setCurrentOrgId(orgId)
            }
        },
        clearCurrentOrgId: () => {
            if (orgStore) {
                orgStore.getState().clearCurrentOrgId()
            }
        },
        currentOrgId,
    }
}
