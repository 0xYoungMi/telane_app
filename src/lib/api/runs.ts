import { apiClient } from "./client"

export interface CreateItemPayload {
    payeeAddress: string
    amount: string
    purpose?: string
    memo?: string
    metadata?: Record<string, string | number | boolean | null>
}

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
    memo?: string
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

export async function createItems(runId: string, items: CreateItemPayload[]): Promise<{ created: number }> {
    return apiClient.post<{ created: number }>(`/runs/${runId}/items`, { items })
}

export async function importItems(runId: string, file: File, orgId: string, mode: 'simple' | 'advanced'): Promise<{ created: number }> {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('orgId', orgId)
    formData.append('mode', mode)

    return apiClient.post<{ created: number }>(`/runs/${runId}/items/import`, formData, {
        headers: {
            'Content-Type': 'multipart/form-data'
        }
    })
}

export async function clearDraftItems(runId: string): Promise<{ deleted: number }> {
    return apiClient.delete<{ deleted: number }>(`/runs/${runId}/items/draft`)
}
