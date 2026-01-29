import { apiClient } from "./client"
import { requestOnce } from "./request-bus"

export interface CreateItemPayload {
    payeeAddress: string
    amount: string
    purpose: ItemPurpose
    note?: string
}

export enum ItemPurpose {
    SALARY = 'salary',
    BONUS = 'bonus',
    REIMBURSEMENT = 'reimbursement',
    CONTRACTOR = 'contractor',
    VENDOR_PAYMENT = 'vendor_payment',
    OTHER = 'other'
}


export interface Run {
    id: string
    orgId: string
    period: string
    purpose: PayrollRunPurpose
    metadata: Record<string, unknown>

    chainId: number
    walletAddress: string
    tokenSymbol: string
    tokenAddress: string
    tokenDecimals: number

    status: PayrollRunStatus
    itemCount?: number
    totalAmount?: string

    createdAt: string
    updatedAt: string
}

export interface SupportedToken {
    id: string
    chainId: number
    symbol: string
    address: string
    decimals: number
}

export interface Item {
    id: string
    runId: string
    itemIndex: number
    payeeLabel?: string
    payeeAddress: string
    amount: string
    purpose: ItemPurpose
    memo?: string
    note?: string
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
    purpose: PayrollRunPurpose
    chainId: number
    tokenAddress: string
    walletAddress: string
}

// export interface ExecuteRunPayload {
//     walletAddress: string
// }

export interface ListRunsResponse {
    runs: Run[]
    limit: number
    offset?: number
    hasMore: boolean
    cursorCreatedAt?: string
    cursorId?: string
}

export interface RunTimelineLog {
    at: string
    type: string
    fromStatus?: PayrollRunStatus
    toStatus?: PayrollRunStatus
    actorType: 'system' | 'user'
    actorId?: string
    metadata?: Record<string, unknown>
}

export interface TimelinePaginatedResponse {
    logs: RunTimelineLog[]
    limit: number
    hasMore: boolean
    nextCursorCreatedAt?: string
    nextCursorId?: string
}

export enum PayrollRunPurpose {
    SALARY = 'salary',
    BONUS = 'bonus',
    REIMBURSEMENT = 'reimbursement',
    CONTRACTOR = 'contractor',
    VENDOR_PAYMENT = 'vendor_payment',
    OTHER = 'other'
}

export enum PayrollRunStatus {
    DRAFT = 'draft',
    EXECUTING = 'executing',
    SUBMITTED = 'submitted',
    SETTLED = 'settled',
    FAILED = 'failed'
}

// export async function listRuns(orgId: string): Promise<ListRunsResponse> {
//     return apiClient.get<ListRunsResponse>('/runs', {
//         params: { orgId }
//     })
// }

export async function listRuns(orgId: string): Promise<ListRunsResponse> {
    return requestOnce(
        `listRuns:${orgId}`,
        () =>
            apiClient.get<ListRunsResponse>('/runs', {
                params: { orgId }
            }),
    )
}

export async function createRun(payload: CreateRunPayload): Promise<{ id: string }> {
    return apiClient.post<{ id: string }>('/runs', payload)
}

export async function executeRun(runId: string): Promise<Run> {
    return apiClient.post<Run>(`/runs/${runId}/execute`)
}

export async function cancelExecute(runId: string): Promise<Run> {
    return apiClient.post<Run>(`/runs/${runId}/execute/cancel`)
}

export async function submitTx(runId: string, txHash: string): Promise<Run> {
    return apiClient.post<Run>(`/runs/${runId}/submit-tx`, { txHash })
}

export async function submitReinspect(runId: string, reason?: string): Promise<{ id: string }> {
    return apiClient.post<{ id: string }>(`/runs/${runId}/reinspect`, reason ? { reason } : {})
}

export async function getRun(runId: string): Promise<Run> {
    return requestOnce(
        `getRun:${runId}`,
        () => apiClient.get<Run>(`/runs/${runId}`),
    )
}

export async function getRunTimeline(runId: string): Promise<TimelinePaginatedResponse> {
    return requestOnce(
        `getRunTimeline:${runId}`,
        () => apiClient.get<TimelinePaginatedResponse>(`/runs/${runId}/timeline`),
    )
}

export async function listItems(runId: string): Promise<ListItemsResponse> {
    return requestOnce(
        `listItems:${runId}`,
        () => apiClient.get<ListItemsResponse>(`/runs/${runId}/items`),
    )
}

export async function createItems(runId: string, items: CreateItemPayload[]): Promise<{ created: number }> {
    return apiClient.post<{ created: number }>(`/runs/${runId}/items`, { items })
}

export async function importItems(runId: string, file: File, mode: 'simple' | 'advanced'): Promise<{ created: number }> {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('mode', mode)

    return apiClient.post<{ created: number }>(`/runs/${runId}/items/import`,
        formData, {
        headers: {
            'Content-Type': 'multipart/form-data'
        }
    }
    )
}

export async function clearDraftItems(runId: string): Promise<{ deleted: number }> {
    return apiClient.delete<{ deleted: number }>(`/runs/${runId}/items/draft`)
}

export async function listSupportedTokens(): Promise<SupportedToken[]> {
    return requestOnce(
        'listSupportedTokens',
        () => apiClient.get<SupportedToken[]>('/runs/supported-tokens'),
    )
}
