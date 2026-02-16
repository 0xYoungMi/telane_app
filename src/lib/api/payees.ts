import { apiClient } from "./client"
import { requestOnce } from "./request-bus"

export interface Payee {
    id: string
    orgId: string
    label?: string
    address: string
    tags: string[]
    metadata?: Record<string, unknown>
    isActive: boolean
    disabledReason?: string
    disabledAt?: string
    createdAt: string
    updatedAt: string
}

export interface ListPayeesResponse {
    items: Payee[]
    limit: number
    offset: number
    hasMore: boolean
    total: number
}

export interface CreatePayeeItemInput {
    label?: string
    address: string
    tags?: string[]
    metadata?: Record<string, unknown>
}

export interface CreatePayeesPayload {
    orgId: string
    items: CreatePayeeItemInput[]
}

export interface CreatePayeesResponse {
    ids: string[]
    created: number
}

export interface UpdatePayeeItemInput {
    address: string
    label?: string
    tags?: string[]
    metadata?: Record<string, unknown>
}

export interface UpdatePayeesPayload {
    orgId: string
    items: UpdatePayeeItemInput[]
}

export interface UpdatePayeesResponse {
    items: Payee[]
    updated: number
}

export interface DeletePayeesPayload {
    orgId: string
    addresses: string[]
    disabledReason?: string
}

export interface DeletePayeesResponse {
    deleted: number
}

export async function listPayees(params: {
    orgId: string
    limit?: number
    offset?: number
}): Promise<ListPayeesResponse> {
    const { orgId, limit, offset } = params
    return requestOnce(
        `listPayees:${orgId}:${limit ?? 50}:${offset ?? 0}`,
        () => apiClient.get<ListPayeesResponse>('/payees', {
            params: {
                orgId,
                limit,
                offset,
            }
        }),
    )
}

export async function createPayees(payload: CreatePayeesPayload): Promise<CreatePayeesResponse> {
    return apiClient.post<CreatePayeesResponse>('/payees', payload)
}

export async function updatePayees(payload: UpdatePayeesPayload): Promise<UpdatePayeesResponse> {
    return apiClient.patch<UpdatePayeesResponse>('/payees', payload)
}

export async function deletePayees(payload: DeletePayeesPayload): Promise<DeletePayeesResponse> {
    return apiClient.delete<DeletePayeesResponse>('/payees', { data: payload })
}

export async function importPayees(params: {
    orgId: string
    file: File
}): Promise<{ created: number }> {
    const formData = new FormData()
    formData.append('orgId', params.orgId)
    formData.append('file', params.file)

    return apiClient.post<{ created: number }>('/payees/import', formData, {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
    })
}
