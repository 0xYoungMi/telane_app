import { apiClient } from "./client"
import { requestOnce } from "./request-bus"

export interface Organization {
    id: string
    name: string
    slug: string
    created_at: string
    updated_at: string
}

export interface CreateOrganizationPayload {
    name?: string
}

export interface JoinOrganizationPayload {
    slugOrName: string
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
    return apiClient.post<Organization>('/organizations/join', payload)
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
