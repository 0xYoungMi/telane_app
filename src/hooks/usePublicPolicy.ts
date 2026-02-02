import { useEffect } from 'react'
import { usePolicyStore } from '@/stores/policyStore'
import { PublicPolicy } from '@/lib/api/policy'

interface UsePublicPolicyResult {
    policies: PublicPolicy | null
    loading: boolean
    loaded: boolean
}

/**
 * Global Public Policy Hook
 *
 * NOTE: This hook provides access to SYSTEM-WIDE public policies (e.g. max_orgs_per_user).
 * - It is strictly GLOBAL and NOT scoped to any specific organization or user.
 * - It does NOT automatically refresh when switching organizations or users.
 * - Do NOT add orgId or userId dependencies to this hook.
 */
export function usePublicPolicy(): UsePublicPolicyResult {
    const { policies, loading, loaded, fetchPolicies } = usePolicyStore()

    useEffect(() => {
        // Automatically fetch on mount
        // The store handles deduplication:
        // - Returns early if already loaded/loading
        // - Returns early if previously failed (error=true) to prevent request storms
        fetchPolicies()
    }, [fetchPolicies])

    return {
        policies,
        loading,
        loaded,
    }
}
