import { apiClient } from "./client"
import { requestOnce } from "./request-bus"
import { getAccessToken } from "@/components/auth/auth-session"

const EXPORT_REQUEST_TIMEOUT_MS = 300000

export interface CreateItemPayload {
    payeeAddress: string
    amount: string
    reference: string
    note?: string
}

export interface Run {
    id: string
    runIndex: number
    orgId: string
    period: string
    purpose: PayrollRunPurpose
    metadata: Record<string, unknown>

    chainId: number
    walletAddress: string | null
    feeTokenAddress: string | null
    tokenSymbol: string
    tokenAddress: string
    tokenDecimals: number

    status: PayrollRunStatus
    itemCount: number
    totalAmount: string
    lastTxSequence: number | null
    allTxCount: number
    hasTimeoutRetry: boolean
    transactionSnapshots: RunTransactionSnapshot[]
    timelineNodes: RunTimelineNode[]

    createdAt: string
    updatedAt: string
}

export interface ListRun {
    id: string
    runIndex: number
    orgId: string
    period: string
    purpose: PayrollRunPurpose



    tokenSymbol: string
    tokenAddress: string
    tokenDecimals: number

    status: PayrollRunStatus
    itemCount: number
    totalAmount: string

    createdAt: string
    updatedAt: string
}

export interface RunTransactionSnapshot {
    txSequence: number
    txHash: string | null
    status: 'submitted' | 'confirmed' | 'failed' | null
    latestScheduledTxRequestStatus: 'pending' | 'submitted' | 'failed' | null
}

export interface RunTimelineNode {
    status: PayrollRunStatus
    at: string
    fromStatus: PayrollRunStatus | null
    toStatus: PayrollRunStatus | null
    failureReason: string | null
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
    txSequence: number
    payeeLabel?: string
    payeeAddress: string
    amount: string
    reference: string
    memo?: string
    note?: string
    status: 'draft' | 'settled'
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

export type ExportJobFileType =
    | 'run_summary_report_pdf'
    | 'run_items_report_pdf'
    | 'execution_trace_report_pdf'
    | 'onchain_proof_report_pdf'
    | 'audit_event_log_report_pdf'
    | 'change_diff_report_pdf'
    | 'employee_payslip_pdf'
    | 'verification_guide_pdf'
    | 'index_pdf'
    | 'manifest_json'
    | 'checksums_txt'

export type SelectableExportFileType =
    | 'run_summary_report_pdf'
    | 'run_items_report_pdf'
    | 'execution_trace_report_pdf'
    | 'onchain_proof_report_pdf'
    | 'audit_event_log_report_pdf'
    | 'change_diff_report_pdf'
    | 'employee_payslip_pdf'

export interface ExportJobFile {
    id?: string
    document_id: string
    file_type: ExportJobFileType
    file_name: string
    mime_type: string
    file_key: string | null
    file_size: number
    checksum: string
    metadata: Record<string, unknown>
    created_at?: string
}

export interface ExportJob {
    id: string
    org_id: string
    run_id: string
    requested_by: string
    zip_file_key: string | null
    zip_file_size: number | null
    zip_checksum: string | null
    expires_at: string | null
    is_expired?: boolean
    created_at: string
    updated_at: string
    error_code: string | null
    error_message: string | null
    selected_items?: unknown
    files?: ExportJobFile[]
    file_count?: number
}

export interface ListExportJobsResponse {
    items: ExportJob[]
    total: number
    page: number
    pageLimit: number
    totalPages: number
    hasNext: boolean
}


export interface CreateRunPayload {
    orgId: string
    period: string
    purpose: PayrollRunPurpose
    chainId: number
    tokenAddress: string
}

export interface UpdateRunPayload {
    period?: string
    purpose?: PayrollRunPurpose
}

export interface ExecuteRunPayload {
    walletAddress: string
    feeTokenAddress: string
    scheduled?: boolean
    validAfter?: number
    validBefore?: number
    concurrent?: boolean
    useAccessKey?: boolean
    accessKeyAddress?: string
    accessKeyExpiresAt?: number
    accessKeyTokenAmountLimit?: string
}

export interface SubmitScheduledTxRequestEntryPayload {
    txSequence: number
    nonceKey: string
    nonce: string
    validAfter: number
    validBefore: number
    serializedTransaction: string
    isAccessKeySignature?: boolean
    accessKeyAddress?: string
    isFeeToken?: boolean
    feeTokenAddress?: string
}

export interface SubmitScheduledTxRequestsPayload {
    entries: SubmitScheduledTxRequestEntryPayload[]
    concurrent?: boolean
}

export interface SubmitTxEntryPayload {
    txSequence: number
    txHash: string
}

export interface SubmitTxsPayload {
    entries: SubmitTxEntryPayload[]
}

export interface ListRunsResponse {
    runs: ListRun[]
    limit: number
    offset: number
    hasMore: boolean
    total: number
}

export enum RunsListSort {
    RUN_INDEX_DESC = 'run_index_desc',
    UPDATED_AT_DESC = 'updated_at_desc',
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
    PARTIAL_FAILED = 'partial_failed',
    FAILED = 'failed'
}

// export async function listRuns(orgId: string): Promise<ListRunsResponse> {
//     return apiClient.get<ListRunsResponse>('/runs', {
//         params: { orgId }
//     })
// }

export async function listRuns(
    orgId: string,
    params: {
        limit?: number
        offset?: number
        sort?: RunsListSort
    } = {},
): Promise<ListRunsResponse> {
    const { limit, offset, sort } = params
    return requestOnce(
        `listRuns:${orgId}:${limit ?? 50}:${offset ?? 0}:${sort ?? ''}`,
        () =>
            apiClient.get<ListRunsResponse>('/runs', {
                params: {
                    orgId,
                    limit,
                    offset,
                    sort,
                }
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

export async function retryTimeout(runId: string): Promise<Run> {
    return apiClient.post<Run>(`/runs/${runId}/retry-timeout`)
}

export async function cloneRun(runId: string): Promise<Run> {
    return apiClient.post<Run>(`/runs/${runId}/clone`)
}

export async function deleteRun(runId: string): Promise<{ ok: true }> {
    return apiClient.post<{ ok: true }>(`/runs/${runId}/delete`)
}

export async function updateRun(runId: string, payload: UpdateRunPayload): Promise<Run> {
    return apiClient.patch<Run>(`/runs/${runId}`, payload)
}

export async function submitTxs(runId: string, payload: SubmitTxsPayload): Promise<Run> {
    return apiClient.post<Run>(`/runs/${runId}/submit-txs`, payload)
}

export async function recoverRun(runId: string, payload: SubmitTxsPayload): Promise<Run> {
    return apiClient.post<Run>(`/runs/${runId}/recover`, payload)
}

export async function submitScheduledTxRequests(
    runId: string,
    payload: SubmitScheduledTxRequestsPayload,
): Promise<Run> {
    return apiClient.post(`/runs/${runId}/submit-scheduled-txs`, payload)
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
    const BATCH_SIZE = 1024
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

export async function createRunExportJob(runId: string): Promise<ExportJob> {
    return apiClient.post<ExportJob>(`/exports/runs/${runId}/jobs`, undefined, {
        timeout: EXPORT_REQUEST_TIMEOUT_MS,
    })
}

export async function createRunExportJobWithSelection(
    runId: string,
    selectedItems: SelectableExportFileType[],
): Promise<ExportJob> {
    return apiClient.post<ExportJob>(`/exports/runs/${runId}/jobs`, {
        selectedItems,
    }, {
        timeout: EXPORT_REQUEST_TIMEOUT_MS,
    })
}

export async function getExportJob(jobId: string): Promise<ExportJob> {
    return apiClient.get<ExportJob>(`/exports/jobs/${jobId}`, {
        timeout: EXPORT_REQUEST_TIMEOUT_MS,
    })
}

export async function listExportJobs(params: {
    orgId: string
    runId?: string
    page?: number
    limit?: number
}): Promise<ListExportJobsResponse> {
    return apiClient.get<ListExportJobsResponse>('/exports/jobs', {
        params,
        timeout: EXPORT_REQUEST_TIMEOUT_MS,
    })
}

export async function downloadExportJobZip(
    jobId: string,
    preferredFilename?: string | null,
): Promise<{ blob: Blob; filename: string }> {
    const baseURL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:9000"
    const accessToken = getAccessToken()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), EXPORT_REQUEST_TIMEOUT_MS)
    let response: Response
    try {
        response = await fetch(`${baseURL}/exports/jobs/${jobId}/download`, {
            method: "GET",
            headers: accessToken
                ? { Authorization: `Bearer ${accessToken}` }
                : undefined,
            signal: controller.signal,
        })
    } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
            throw new Error("Export download timed out. Please retry.")
        }
        throw error
    } finally {
        clearTimeout(timeout)
    }

    if (!response.ok) {
        let message = `Failed to download export archive (${response.status})`
        try {
            const data = await response.json()
            if (data && typeof data === "object") {
                if ("message" in data && typeof data.message === "string") {
                    message = data.message
                } else if ("error" in data && typeof data.error === "string") {
                    message = data.error
                }
            }
        } catch {
            // Keep default message when error body is non-JSON
        }
        throw new Error(message)
    }

    const contentDisposition = response.headers.get("content-disposition") || ""
    const match = contentDisposition.match(/filename=\"?([^\";]+)\"?/)
    const fallbackFilename = preferredFilename || `payrun_export_${jobId}.zip`

    return {
        blob: await response.blob(),
        filename: match?.[1] || fallbackFilename,
    }
}

export async function listSupportedTokens(orgId: string): Promise<SupportedToken[]> {
    return requestOnce(
        `listSupportedTokens:${orgId}`,
        () => apiClient.get<SupportedToken[]>('/runs/supported-tokens', { params: { orgId } }),
    )
}

export async function generateRunPdf(
    runId: string,
    type: "run_summary_report_pdf"
        | "run_items_report_pdf"
        | "execution_trace_report_pdf"
        | "onchain_proof_report_pdf"
        | "audit_event_log_report_pdf"
        | "employee_payslip_pdf"
        | "change_diff_report_pdf",
): Promise<{ blob: Blob; filename: string }> {
    const baseURL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:9000"
    const accessToken = getAccessToken()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), EXPORT_REQUEST_TIMEOUT_MS)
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
