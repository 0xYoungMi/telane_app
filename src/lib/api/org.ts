import { apiClient } from "./client"

export interface Organization {
    id: string
    name: string
    slug: string
    created_at: string
    updated_at: string
}

export interface CreateOrganizationPayload {
    name: string
    slug: string
}

export async function fetchOrganizations(): Promise<Organization[]> {
    return apiClient.get<Organization[]>('/organizations')
}

export async function createOrganization(payload: CreateOrganizationPayload): Promise<Organization> {
    return apiClient.post<Organization>('/organizations', payload)
}
