import { publicActions, walletActions, createWalletClient, custom, createClient } from 'viem'
import { tempoModerato } from 'viem/chains'
import { tempoActions } from 'viem/tempo'
import { KeyManager, webAuthn } from 'wagmi/tempo'
import { createConfig, http, useConnection } from 'wagmi'

/**
 * Tempo client factory.
 *
 * NOTE: In the web app we will use RainbowKit/Wagmi for wallet connectivity.
 * This file is intended for creating a typed viem client instance once we have
 * a transport and (optionally) an account.
 */
export function createTempoWalletClient() {
    if (!window.ethereum) throw new Error('No injected wallet found')

    return createClient({
        chain: tempoModerato,
        transport: http(),
 
    })
        .extend(publicActions)
        .extend(walletActions)
        .extend(tempoActions())
}


// export function createTempoClient() {
//     const client = createClient({
//         chain: tempoModerato,
//         transport: http(),
//         connectors: [webAuthn({
//             grantAccessKey: true,
//             keyManager: KeyManager.http('/passkeys'),
//         })],
//     })
    

//     console.log(client)
//     return client
// }