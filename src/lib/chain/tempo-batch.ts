import { encodeFunctionData, type Abi, Address, isHash } from 'viem'
import type { TempoTransferWithMemoCallInput } from './types'
import { createTempoClient } from './tempo-client'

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

    const client = createTempoClient()

    const builtCalls = calls.map(call => buildTransferWithMemoCall(to, call))

    const [address] = await client.getAddresses()

    console.log('sendTransaction', {
        account: address,
        to,
        calls: builtCalls
    })

    const receipt = await client.sendTransaction({
        account: address,
        to,
        calls: builtCalls
    })
    console.log('receipt:', receipt)

    return receipt
}
