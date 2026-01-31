import { apiClient } from "./client"
import { requestOnce } from "./request-bus"

export interface Organization {
    id: string
    name: string
    slug: string
    created_at: string
}

export interface CreateOrganizationPayload {
    name?: string
}

export interface JoinOrganizationPayload {
    slugOrName: string
}

export interface SubmitJoinRequestPayload {
    message?: string
}

export async function fetchOrganizations(): Promise<Organization[]> {
    return requestOnce(
        'fetchOrganizations',
        () => apiClient.get<Organization[]>('/organizations'),
    )
}

export async function ensureOrganizations(): Promise<Organization[]> {
    return apiClient.post<Organization[]>('/organizations/ensure')
}

export async function createOrganization(payload: CreateOrganizationPayload): Promise<Organization> {
    return apiClient.post<Organization>('/organizations', payload)
}

export async function joinOrganization(payload: JoinOrganizationPayload): Promise<Organization> {
    const org = await fetchOrganizationBySlug(payload.slugOrName)
    await submitJoinRequest(org.id, {})
    // TODO: return the organization after the join request is approved
    return org
}

export async function submitJoinRequest(orgId: string, payload: SubmitJoinRequestPayload): Promise<{ id: string }> {
    return apiClient.post<{ id: string }>(`/orgs/${orgId}/join-requests`, payload)
}

export async function fetchOrganizationBySlug(slug: string): Promise<Organization> {
    return requestOnce(
        `fetchOrganizationBySlug:${slug}`,
        () => apiClient.get<Organization>(`/organizations/slug/${slug}`),
    )
}


export async function generateWalletSiweChallenge(
    orgId: string,
    address: string,
    chainId: number
): Promise<{ domain: string; uri: string; statement: string; nonce: string }> {
    return apiClient.post(`/organizations/${orgId}/wallets/siwe/challenge`, {
        address,
        chain_id: chainId,
    })
}

export async function verifyWalletSiweAndBind(
    orgId: string,
    message: string,
    signature: string
): Promise<void> {
    await apiClient.post(`/organizations/${orgId}/wallets/siwe/verify`, {
        message,
        signature,
    })
}

export async function hasBoundWallet(
    orgId: string,
    chainId: number,
    address: string
): Promise<boolean> {
    const response = await requestOnce(
        `hasBoundWallet:${orgId}:${chainId}:${address}`,
        () => apiClient.get<{ verified: boolean }>(
            `/organizations/${orgId}/wallets/verify-status`,
            {
                params: {
                    chainId,
                    address,
                },
            }
        ),
    )

    return response.verified
}
