import { encodeFunctionData, type Abi, Address, isHash, Hex, createPublicClient } from 'viem'
import type { TempoTransferWithMemoCallInput } from './types'
import { createTempoWalletClient } from './tempo-client'
import { tempo } from 'wagmi/chains'

// Minimal TIP-20 ABI fragment required for batch transfers with memos.
// Source: Tempo docs (TIP-20 contracts expose transferWithMemo).
const TIP20_TRANSFER_WITH_MEMO_ABI = [
    {
        type: 'function',
        name: 'transferWithMemo',
        stateMutability: 'nonpayable',
        inputs: [
            { name: 'to', type: 'address' },
            { name: 'amount', type: 'uint256' },
            { name: 'memo', type: 'bytes32' },
        ],
        outputs: [],
    },
] as const satisfies Abi

export const ACCOUNT_KEYCHAIN_ABI = [
    {
        type: 'function',
        name: 'getKeys',
        stateMutability: 'view',
        inputs: [],
        outputs: [
            {
                name: 'keys',
                type: 'tuple[]',
                components: [
                    { name: 'identifier', type: 'bytes32' },
                    { name: 'permissions', type: 'uint256' },
                    { name: 'revoked', type: 'bool' },
                ],
            },
        ],
    },
] as const

export function buildTransferWithMemoCall(to: Address, input: TempoTransferWithMemoCallInput) {
    if (!isHash(input.memo)) {
        throw new Error('memo must be bytes32 hex')
    }

    const data = encodeFunctionData({
        abi: TIP20_TRANSFER_WITH_MEMO_ABI,
        functionName: 'transferWithMemo',
        args: [input.to, BigInt(input.amount), input.memo],
    })

    return {
        to,
        data,
    }
}

/**
 * Submit a Tempo batch transaction composed of TIP-20 `transferWithMemo` calls.
 *
 * Requires a Tempo-enabled viem client (i.e. `.extend(tempoActions())`).
 */
export async function submitTempoBatchTransfers(params: {
    to: Address
    calls: TempoTransferWithMemoCallInput[]
}) {
    const { to, calls } = params

    const client = createTempoWalletClient()

    const builtCalls = calls.map(call => buildTransferWithMemoCall(to, call))

    const [address] = await client.getAddresses()

    console.log('sendTransaction', {
        account: address,
        to,
        calls: builtCalls
    })

    const receipt = await client.sendTransactionSync({
        account: address,
        to,
        calls: builtCalls
    })
    console.log('receipt:', receipt)

    return receipt
}


export async function checkTempoAccessKeyOnChain(params: {
    walletAddress: Address
    accessKeyIdentifier: Hex
}) {
    const { walletAddress, accessKeyIdentifier } = params

    const client = createTempoWalletClient()

    const keys = await client.readContract({
        address: walletAddress,
        abi: ACCOUNT_KEYCHAIN_ABI,
        functionName: 'getKeys',
    })

    const key = keys.find(
        (k) => k.identifier.toLowerCase() === accessKeyIdentifier.toLowerCase()
    )

    if (!key) {
        return { valid: false, reason: 'NOT_FOUND' as const }
    }

    if (key.revoked) {
        return { valid: false, reason: 'REVOKED' as const }
    }

    // 可选：权限位检查（如果你有 execute bit）
    // if (!hasExecutePermission(key.permissions)) { ... }

    return { valid: true as const }
}
