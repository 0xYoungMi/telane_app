import { useEffect } from 'react'
import { useSupportedTokens } from '@/stores/supported-tokens-store'
import { useOrgStore } from '@/stores/use-org-store'

export function useSupportedTokensStore() {
    const {
        supportedTokens,
        loading,
        error,
        loaded,
        activeOrgId,
        loadSupportedTokens,
    } = useSupportedTokens()
    const { currentOrgId, organizations } = useOrgStore()
    const orgs = organizations ?? []
    const isCurrentOrgValid = !!currentOrgId && orgs.some((org) => org.id === currentOrgId)

    useEffect(() => {
        if (!currentOrgId || !isCurrentOrgValid) {
            loadSupportedTokens(null)
            return
        }
        if (loaded === false || activeOrgId !== currentOrgId) {
            void loadSupportedTokens(currentOrgId)
        }
    }, [activeOrgId, currentOrgId, isCurrentOrgValid, loaded, loadSupportedTokens])

    return {
        supportedTokens,
        loading,
        error,
        reload: loadSupportedTokens,
    }
}
