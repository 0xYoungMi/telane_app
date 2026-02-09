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
    const { currentOrgId } = useOrgStore()

    useEffect(() => {
        if (!currentOrgId) {
            loadSupportedTokens(null)
            return
        }
        if (loaded === false || activeOrgId !== currentOrgId) {
            loadSupportedTokens(currentOrgId)
        }
    }, [activeOrgId, currentOrgId, loaded, loadSupportedTokens])

    return {
        supportedTokens,
        loading,
        error,
        reload: loadSupportedTokens,
    }
}
