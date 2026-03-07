import { encodeFunctionData, type Abi, Address, isHash, Hex, maxUint256 } from 'viem'
import type { TempoTransferWithMemoCallInput } from './types'
import { createTempoWalletClient } from './tempo-client'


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

export const RESERVED_NONCE_KEYS_PER_RUN = BigInt(32)

export function getRunSequenceNonceKey(runIndex: number, sequenceSlot: number): bigint {
    if (!Number.isInteger(runIndex) || runIndex <= 0) {
        throw new Error('run index is invalid')
    }

    if (!Number.isInteger(sequenceSlot) || sequenceSlot <= 0 || sequenceSlot > Number(RESERVED_NONCE_KEYS_PER_RUN)) {
        throw new Error('tx sequence slot exceeds reserved nonce key range')
    }

    const runIndexBig = BigInt(runIndex)
    const nonceKeyStart =
        (maxUint256 - BigInt(1)) - ((runIndexBig - BigInt(1)) * RESERVED_NONCE_KEYS_PER_RUN)

    return nonceKeyStart - (BigInt(sequenceSlot) - BigInt(1))
}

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
    const { to, calls: raws } = params

    // const client = createTempoWalletClient()

    const calls = raws.map(call => buildTransferWithMemoCall(to, call))

    // const receipt = await client.sendTransactionSync({ calls })
    console.log('receipt:', calls)

    return calls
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
