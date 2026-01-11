import { apiClient } from "./client"

export interface Payee {
    id: string
    orgId: string
    label: string
    address: string
    isActive: boolean
    createdAt: string
    updatedAt: string
}

export interface ListPayeesResponse {
    items: Payee[]
    limit: number
    offset?: number
    hasMore: boolean
}

export async function listPayees(orgId: string): Promise<ListPayeesResponse> {
    return apiClient.get<ListPayeesResponse>('/payees', {
        params: { orgId }
    })
}
