import { publicActions, walletActions, createWalletClient, custom } from 'viem'
import { tempoModerato } from 'viem/chains'
import { tempoActions } from 'viem/tempo'

/**
 * Tempo client factory.
 *
 * NOTE: In the web app we will use RainbowKit/Wagmi for wallet connectivity.
 * This file is intended for creating a typed viem client instance once we have
 * a transport and (optionally) an account.
 */
export function createTempoClient() {
    if (!window.ethereum) throw new Error('No injected wallet found')
        
    return createWalletClient({
        chain: tempoModerato,
        transport: custom(window.ethereum),
    })
        .extend(publicActions)
        .extend(walletActions)
        .extend(tempoActions())
}

