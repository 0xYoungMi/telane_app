import { apiClient } from "./client"
import { requestOnce } from "./request-bus"
import { getAccessToken } from "@/components/auth/auth-session"

export interface CreateItemPayload {
    payeeAddress: string
    amount: string
    reference: string
    note?: string
}

export interface Run {
    id: string
    orgId: string
    period: string
    purpose: PayrollRunPurpose
    metadata: Record<string, unknown>

    chainId: number
    walletAddress?: string | null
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
    name?: string
    source: 'system' | 'org'
    isSystem: boolean
}

export interface Item {
    id: string
    runId: string
    itemIndex: number
    payeeLabel?: string
    payeeAddress: string
    amount: string
    reference: string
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

export interface DraftEditItem {
    id: string
    runId: string
    sessionId: string
    sourceItemId?: string | null
    itemIndex: number
    payeeId?: string | null
    payeeAddress: string
    amount: string
    reference?: string | null
    note?: string | null
    rowVersion: number
    createdAt: string
    updatedAt: string
}

export interface RunEditSession {
    sessionId: string
    runId: string
    orgId?: string
    status: 'active' | 'committed' | 'canceled'
    reused?: boolean
    expiresAt?: string
}

export interface RunEditSessionPageResponse {
    sessionId: string
    runId: string
    page: number
    limit: number
    total: number
    totalPages: number
    hasNext: boolean
    items: DraftEditItem[]
}

export interface RunEditSessionPatchPayload {
    sessionId: string
    create?: BatchCreateItemPayload[]
    update?: (BatchUpdateItemPayload & { rowVersion?: number })[]
    delete?: string[]
}

export interface RunEditSessionPatchResponse {
    created: number
    updated: number
    deleted: number
}

export interface RunEditSessionCommitResponse {
    sessionId: string
    runId: string
    appliedCount: number
    created: number
    updated: number
    deleted: number
    status: 'committed'
}

export interface CreateRunPayload {
    orgId: string
    period: string
    purpose: PayrollRunPurpose
    chainId: number
    tokenAddress: string
}

export interface ExecuteRunPayload {
    walletAddress: string
    scheduled?: boolean
    validAfter?: number
    validBefore?: number
    timezone?: string
}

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
    READY = 'ready',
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

export async function executeRun(runId: string, payload: ExecuteRunPayload): Promise<Run> {
    return apiClient.post<Run>(`/runs/${runId}/execute`, payload)
}

export async function markRunReady(runId: string): Promise<Run> {
    return apiClient.post<Run>(`/runs/${runId}/ready`)
}

export async function cancelRunReady(runId: string): Promise<Run> {
    return apiClient.post<Run>(`/runs/${runId}/ready/cancel`)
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

export interface ListItemsParams {
    limit?: number
    offset?: number
    cursorCreatedAt?: string
    cursorId?: string
}

export async function listItems(runId: string, params: ListItemsParams = {}): Promise<ListItemsResponse> {
    const queryParams = new URLSearchParams()
    if (params.limit) queryParams.set('limit', params.limit.toString())
    if (params.offset !== undefined) queryParams.set('offset', params.offset.toString())
    if (params.cursorCreatedAt) queryParams.set('cursorCreatedAt', params.cursorCreatedAt)
    if (params.cursorId) queryParams.set('cursorId', params.cursorId)

    const queryString = queryParams.toString()
    const cacheKey = `listItems:${runId}:${queryString}`

    return requestOnce(
        cacheKey,
        () => apiClient.get<ListItemsResponse>(`/runs/${runId}/items`, { params }),
    )
}

export async function fetchAllItems(runId: string): Promise<Item[]> {
    const BATCH_SIZE = 200
    let allItems: Item[] = []
    let offset = 0
    let hasMore = true

    while (hasMore) {
        const response = await listItems(runId, { limit: BATCH_SIZE, offset })
        allItems = [...allItems, ...response.items]
        hasMore = response.hasMore
        offset += BATCH_SIZE
    }

    return allItems
}

export async function createItems(runId: string, items: CreateItemPayload[]): Promise<{ created: number }> {
    return apiClient.post<{ created: number }>(`/runs/${runId}/items`, { items })
}

export async function createItem(runId: string, item: CreateItemPayload): Promise<{ created: number }> {
    return createItems(runId, [item])
}

export interface BatchCreateItemPayload extends CreateItemPayload {
    clientKey?: string
}

export interface BatchUpdateItemPayload extends Partial<CreateItemPayload> {
    id: string
}

export interface BatchPatchItemsPayload {
    create?: BatchCreateItemPayload[]
    update?: BatchUpdateItemPayload[]
    delete?: string[]
}

export async function patchItems(runId: string, payload: BatchPatchItemsPayload): Promise<{ created: number; updated: number; deleted: number }> {
    return apiClient.patch<{ created: number; updated: number; deleted: number }>(`/runs/${runId}/items`, payload)
}

export async function updateItem(runId: string, itemId: string, payload: Partial<CreateItemPayload>): Promise<Item> {
    return apiClient.patch<Item>(`/runs/${runId}/items/${itemId}`, payload)
}

export async function deleteItem(runId: string, itemId: string): Promise<void> {
    return apiClient.delete<void>(`/runs/${runId}/items/${itemId}`)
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

export async function listSupportedTokens(orgId: string): Promise<SupportedToken[]> {
    return requestOnce(
        `listSupportedTokens:${orgId}`,
        () => apiClient.get<SupportedToken[]>('/runs/supported-tokens', { params: { orgId } }),
    )
}

export async function validateCustomToken(params: {
    orgId: string
    chainId: number
    tokenAddress: string
}): Promise<SupportedToken> {
    return apiClient.post<SupportedToken>('/runs/validate-token', params)
}

export async function startRunEditSession(runId: string): Promise<RunEditSession> {
    return apiClient.post<RunEditSession>(`/runs/${runId}/edit-session/start`)
}

export async function getRunEditSessionPage(
    runId: string,
    params: { sessionId: string; page?: number; limit?: number },
): Promise<RunEditSessionPageResponse> {
    return apiClient.get<RunEditSessionPageResponse>(`/runs/${runId}/edit-session/page`, {
        params: {
            sessionId: params.sessionId,
            page: params.page,
            limit: params.limit,
        },
    })
}

export async function patchRunEditSession(
    runId: string,
    payload: RunEditSessionPatchPayload,
): Promise<RunEditSessionPatchResponse> {
    return apiClient.patch<RunEditSessionPatchResponse>(`/runs/${runId}/edit-session`, payload)
}

export async function commitRunEditSession(
    runId: string,
    sessionId: string,
): Promise<RunEditSessionCommitResponse> {
    return apiClient.post<RunEditSessionCommitResponse>(`/runs/${runId}/edit-session/commit`, { sessionId })
}

export async function cancelRunEditSession(
    runId: string,
    sessionId: string,
): Promise<RunEditSession> {
    return apiClient.post<RunEditSession>(`/runs/${runId}/edit-session/cancel`, { sessionId })
}

export async function generateRunPdf(
    runId: string,
    type: "run_summary_report_pdf" | "run_items_report_pdf" | "runs_ledger_report_pdf",
): Promise<{ blob: Blob; filename: string }> {
    const baseURL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
    const accessToken = getAccessToken()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 45000)
    let response: Response
    try {
        response = await fetch(`${baseURL}/exports/runs/${runId}/pdf?type=${encodeURIComponent(type)}`, {
            method: "GET",
            headers: accessToken
                ? { Authorization: `Bearer ${accessToken}` }
                : undefined,
            signal: controller.signal,
        })
    } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
            throw new Error("PDF generation timed out. Please retry.")
        }
        throw error
    } finally {
        clearTimeout(timeout)
    }

    if (!response.ok) {
        let message = `Failed to generate PDF (${response.status})`
        try {
            const data = await response.json()
            if (data && typeof data === "object" && "message" in data && typeof data.message === "string") {
                message = data.message
            }
        } catch {
            // Keep default message when error body is non-JSON
        }
        throw new Error(message)
    }

    const contentDisposition = response.headers.get("content-disposition") || ""
    const match = contentDisposition.match(/filename=\"?([^\";]+)\"?/)
    const filename = match?.[1] || `${type}-${runId}.pdf`

    return {
        blob: await response.blob(),
        filename,
    }
}
