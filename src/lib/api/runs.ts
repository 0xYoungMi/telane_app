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

export interface Item {
    id: string
    runId: string
    payeeLabel?: string
    payeeAddress: string
    amount: string
    status: string
    createdAt: string
    updatedAt: string
}

export interface ListItemsResponse {
    items: Item[]
    limit: number
    offset?: number
    hasMore: boolean
    cursorCreatedAt?: string
    cursorId?: string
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

export async function getRun(runId: string): Promise<Run> {
    return apiClient.get<Run>(`/runs/${runId}`)
}

export async function listItems(runId: string): Promise<ListItemsResponse> {
    return apiClient.get<ListItemsResponse>(`/runs/${runId}/items`)
}
