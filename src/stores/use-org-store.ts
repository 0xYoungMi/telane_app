import { useEffect, useState, useRef } from 'react'
import { createUserOrgStore } from './org-store'
import { createClient } from '@/lib/supabase/client'
import { registerStoreForReset } from './reset-stores'

export const useOrgStore = () => {
    const [currentOrgId, setCurrentOrgIdState] = useState<string | undefined>(undefined)
    const orgStoreRef = useRef<ReturnType<typeof createUserOrgStore> | null>(null)
    const userIdRef = useRef<string | null>(null)

    useEffect(() => {
        const initializeStore = async () => {
            const supabase = createClient()
            const { data: { session } } = await supabase.auth.getSession()

            if (!session?.user?.id) {
                return
            }

            const userId = session.user.id

            // If user changed, cleanup old store and create new one
            if (userId !== userIdRef.current) {
                // Cleanup old store
                if (orgStoreRef.current) {
                    // Zustand stores don't have explicit destroy method
                    // Just clear the reference
                    orgStoreRef.current = null
                }

                userIdRef.current = userId

                // Create new user-specific store
                const orgStore = createUserOrgStore(userId)
                orgStoreRef.current = orgStore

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
        }

        const cleanup = initializeStore()

        return () => {
            cleanup.then(unsubscribe => {
                if (unsubscribe) unsubscribe()
            })
        }
    }, []) // Empty array is intentional - we handle session changes internally

    return {
        setCurrentOrgId: (orgId: string) => {
            if (orgStoreRef.current) {
                orgStoreRef.current.getState().setCurrentOrgId(orgId)
            }
        },
        clearCurrentOrgId: () => {
            if (orgStoreRef.current) {
                orgStoreRef.current.getState().clearCurrentOrgId()
            }
        },
        currentOrgId,
    }
}
