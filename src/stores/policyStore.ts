import { create } from 'zustand'
import { fetchPublicPolicy, PublicPolicy } from '@/lib/api/policy'

interface PolicyStoreState {
    policies: PublicPolicy | null
    loading: boolean
    loaded: boolean
    error: boolean

    fetchPolicies: (force?: boolean) => Promise<void>
}

export const usePolicyStore = create<PolicyStoreState>((set, get) => ({
    policies: null,
    loading: false,
    loaded: false,
    error: false,

    fetchPolicies: async (force = false) => {
        const state = get()
        // If loading, loaded, or previously failed (error=true), skip request
        // unless forced.
        if (!force && (state.loaded || state.loading || state.error)) {
            return
        }

        set({ loading: true, error: false })

        try {
            const policies = await fetchPublicPolicy()
            set({ policies, loaded: true, error: false })
        } catch (err) {
            console.error('Failed to fetch public policy:', err)
            // Set error=true to prevent infinite retry loops on component mount
            set({ error: true })
        } finally {
            set({ loading: false })
        }
    },
}))
