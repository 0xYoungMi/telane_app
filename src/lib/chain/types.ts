import { Address, Hex } from "viem"

// Tempo TIP-20 tokens support `transferWithMemo(address,uint256,bytes32)`.
// In Payrun, memo is server-derived (keccak256(runId:itemId)), and is read-only in the UI.
// memo must be bytes32 hex
export interface TempoTransferWithMemoCallInput {
    tokenAddress: Address
    to: Address
    // Raw onchain amount in token base units (integer) as string.
    // Keep it as string to avoid JS number precision issues.
    amount: string
    memo: Hex
}


