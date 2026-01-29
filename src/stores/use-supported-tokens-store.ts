import { useEffect } from 'react'
import { useSupportedTokens } from '@/stores/supported-tokens-store'

export function useSupportedTokensStore() {
    const {
        supportedTokens,
        loading,
        error,
        loaded,
        loadSupportedTokens,
    } = useSupportedTokens()

    useEffect(() => {
        if (loaded === false) {
            loadSupportedTokens()
        }
    }, [loaded, loadSupportedTokens])

    return {
        supportedTokens,
        loading,
        error,
        reload: loadSupportedTokens,
    }
}