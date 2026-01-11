import { apiClient } from "./client"

export interface Run {
    id: string
    orgId: string
    period: string
    purpose?: string
    memo?: string
    metadata: Record<string, unknown>
    token: 'USDC' | 'USDT' | 'OTHER'
    tokenAddress: string
    status: string
    createdAt: string
    updatedAt: string
}

export interface CreateRunPayload {
    orgId: string
    period: string
    purpose?: string
    memo?: string
    token: 'USDC' | 'USDT' | 'OTHER'
    tokenAddress?: string
}

export interface ListRunsResponse {
    items: Run[]
    limit: number
    offset?: number
    hasMore: boolean
    cursorCreatedAt?: string
    cursorId?: string
}

export async function listRuns(orgId: string): Promise<ListRunsResponse> {
    return apiClient.get<ListRunsResponse>('/runs', {
        params: { orgId }
    })
}

export async function createRun(payload: CreateRunPayload): Promise<{ id: string }> {
    return apiClient.post<{ id: string }>('/runs', payload)
}
