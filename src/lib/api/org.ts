import { apiClient } from "./client"
import { requestOnce } from "./request-bus"
import type { BillingSnapshot } from "@/stores/billing-store"

export type Role = 'owner' | 'executor' | 'member'

export interface Organization {
    id: string
    name: string
    slug: string
    created_at: string
    role: Role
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

export interface JoinRequestResponse {
    id: string
    orgId: string
    orgName: string
    orgSlug: string
    requesterUserId: string
    requesterName: string | null
    requesterEmail: string | null
    status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired'
    message: string | null
    decidedAt: string | null
    decidedBy: string | null
    createdAt: string
    updatedAt: string
}

export interface JoinRequestsPaginatedResponse {
    items: JoinRequestResponse[]
    limit: number
    hasMore: boolean
    nextCursorCreatedAt?: string
    nextCursorId?: string
}

export type JoinEligibilityReason =
    | 'ok'
    | 'plan_free'
    | 'already_member'
    | 'request_pending'

export interface OrganizationLookupResponse {
    id: string
    name: string
    slug: string
    status: 'active' | 'suspended' | 'deleted'
    createdAt: string
    plan: 'free' | 'pro' | 'unlimited'
    joinEligibility: {
        canRequestJoin: boolean
        reason: JoinEligibilityReason
    }
}

export interface RejectJoinRequestPayload {
    reason?: string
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

export async function submitJoinRequest(orgId: string, payload: SubmitJoinRequestPayload): Promise<{ id: string }> {
    return apiClient.post<{ id: string }>(`/organizations/${orgId}/join-requests`, payload)
}

export async function listMyJoinRequests(params?: {
    status?: JoinRequestResponse['status']
    limit?: number
    cursorCreatedAt?: string
    cursorId?: string
}): Promise<JoinRequestsPaginatedResponse> {
    return apiClient.get<JoinRequestsPaginatedResponse>('/join-requests', {
        params: {
            status: params?.status,
            limit: params?.limit,
            cursorCreatedAt: params?.cursorCreatedAt,
            cursorId: params?.cursorId,
        },
    })
}

export async function listOrgJoinRequests(orgId: string): Promise<JoinRequestsPaginatedResponse> {
    return apiClient.get<JoinRequestsPaginatedResponse>(`/organizations/${orgId}/join-requests`)
}

export async function cancelJoinRequest(id: string): Promise<void> {
    await apiClient.post(`/join-requests/${id}/cancel`)
}

export async function approveJoinRequest(id: string): Promise<void> {
    await apiClient.post(`/join-requests/${id}/approve`)
}

export async function rejectJoinRequest(id: string, payload: RejectJoinRequestPayload = {}): Promise<void> {
    await apiClient.post(`/join-requests/${id}/reject`, payload)
}

export async function fetchOrganizationBySlug(slug: string): Promise<OrganizationLookupResponse> {
    return requestOnce(
        `fetchOrganizationBySlug:${slug}`,
        () => apiClient.get<OrganizationLookupResponse>(`/organizations/slug/${slug}`),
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

export async function fetchOrgBillingSnapshot(orgId: string): Promise<BillingSnapshot> {
    return requestOnce(
        `fetchOrgBillingSnapshot:${orgId}`,
        () => apiClient.get<BillingSnapshot>(`/organizations/${orgId}/billing`)
    )
}

export interface OrgHistoricalStatsResponse {
    totalRuns: number
    totalItems: number
    totalAmount: string
    lastActivity: string | null
}

export async function getOrgHistoricalStats(orgId: string): Promise<OrgHistoricalStatsResponse> {
    return requestOnce(
        `getOrgHistoricalStats:${orgId}`,
        () => apiClient.get<OrgHistoricalStatsResponse>(`/organizations/${orgId}/stats/historical`),
    )
}


export interface OrgMember {
    userId: string
    name: string | null
    email: string | null
    role: Role
    status: 'active' | 'disabled'
    joinedAt: string | null
    createdAt: string
}

export async function fetchOrganizationMembers(orgId: string): Promise<OrgMember[]> {
    return apiClient.get<OrgMember[]>(`/organizations/${orgId}/members`)
}

export async function updateOrganizationMemberRole(
    orgId: string,
    userId: string,
    role: Role,
): Promise<void> {
    await apiClient.patch(`/organizations/${orgId}/members/${userId}/role`, { role })
}

export async function removeOrganizationMember(
    orgId: string,
    userId: string,
): Promise<void> {
    await apiClient.delete(`/organizations/${orgId}/members/${userId}`)
}


export async function transferOrganizationOwnership(
    orgId: string,
    targetUserId: string,
): Promise<void> {
    await apiClient.post(`/organizations/${orgId}/ownership/transfer`, {
        targetUserId,
    })
}

export async function deleteOrganization(orgId: string): Promise<void> {
    await apiClient.delete(`/organizations/${orgId}`)
}

export interface OrgSupportedToken {
    id: string
    orgId: string
    chainId: number
    symbol: string
    address: string
    decimals: number
    name?: string
    isActive: boolean
    createdBy?: string
    createdAt: string
    updatedAt: string
}

export interface OrgSupportedTokensPaginatedResponse {
    items: OrgSupportedToken[]
    limit: number
    offset: number
    hasMore: boolean
}

export interface AddOrgSupportedTokenPayload {
    chainId: number
    symbol: string
    tokenAddress: string
    decimals: number
    name?: string
}

export async function listOrgSupportedTokens(
    orgId: string,
    params?: { limit?: number; offset?: number },
): Promise<OrgSupportedTokensPaginatedResponse> {
    return apiClient.get<OrgSupportedTokensPaginatedResponse>(`/organizations/${orgId}/supported-tokens`, {
        params: {
            limit: params?.limit,
            offset: params?.offset,
        },
    })
}

export async function addOrgSupportedToken(
    orgId: string,
    payload: AddOrgSupportedTokenPayload,
): Promise<OrgSupportedToken> {
    return apiClient.post<OrgSupportedToken>(`/organizations/${orgId}/supported-tokens`, payload)
}

export async function removeOrgSupportedToken(
    orgId: string,
    tokenId: string,
): Promise<OrgSupportedToken> {
    return apiClient.delete<OrgSupportedToken>(`/organizations/${orgId}/supported-tokens/${tokenId}`)
}

export interface OrgSpendingLimitResponse {
    runLimit: string | null
    itemLimit: string | null
}

export interface UpdateOrgSpendingLimitPayload {
    runLimit?: string | null
    itemLimit?: string | null
}

export interface OrgPolicyTogglesResponse {
    spendingLimit: boolean
    assetAllowlist: boolean
    addressAllowlist: boolean
}

export interface UpdateOrgPolicyTogglesPayload {
    spendingLimit?: boolean
    assetAllowlist?: boolean
    addressAllowlist?: boolean
}

export async function getOrgSpendingLimit(orgId: string): Promise<OrgSpendingLimitResponse> {
    return apiClient.get<OrgSpendingLimitResponse>(`/organizations/${orgId}/spending-limit`)
}

export async function updateOrgSpendingLimit(
    orgId: string,
    payload: UpdateOrgSpendingLimitPayload,
): Promise<OrgSpendingLimitResponse> {
    return apiClient.patch<OrgSpendingLimitResponse>(`/organizations/${orgId}/spending-limit`, payload)
}

export async function getOrgPolicyToggles(orgId: string): Promise<OrgPolicyTogglesResponse> {
    return apiClient.get<OrgPolicyTogglesResponse>(`/organizations/${orgId}/policy-toggles`)
}

export async function updateOrgPolicyToggles(
    orgId: string,
    payload: UpdateOrgPolicyTogglesPayload,
): Promise<OrgPolicyTogglesResponse> {
    return apiClient.patch<OrgPolicyTogglesResponse>(`/organizations/${orgId}/policy-toggles`, payload)
}
