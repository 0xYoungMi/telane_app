import { apiClient } from "./client"
import { requestOnce } from "./request-bus"
import type {
    AuthenticationResponseJSON,
    PublicKeyCredentialCreationOptionsJSON,
    RegistrationResponseJSON,
} from '@simplewebauthn/types'


export async function getRegistrationOptions(): Promise<{ options: PublicKeyCredentialCreationOptionsJSON; regToken: string }> {
    return requestOnce(
        'getRegistrationOptions',
        () => apiClient.get<{ options: PublicKeyCredentialCreationOptionsJSON; regToken: string }>('/passkeys/registration-options'),
    )
}

export async function registerPasskey(regToken: string, attestationResponse: RegistrationResponseJSON): Promise<void> {
    await apiClient.post('/passkeys/register', {
        regToken,
        attestationResponse,
    })
}

export async function hasActivePasskey(): Promise<boolean> {
    const response = await requestOnce(
        'hasActivePasskey',
        () => apiClient.get<{ hasPasskey: boolean }>('/passkeys/me/has-active'),
    )
    return response.hasPasskey
}

export async function getAccessKeyAuthorization(params: {
    orgId: string
    chainId: number
    walletAddress: string
}): Promise<{ authorized: boolean; accessKeyIdentifier?: string; identifier?: string }> {
    return requestOnce(
        `getAccessKeyAuthorization:${params.orgId}:${params.chainId}:${params.walletAddress}`,
        () => apiClient.get('/passkeys/access-key', { params }),
    )
}

export async function createTempoIntent(orgId: string): Promise<{
    intentToken: string
    expiresAt: number
    allowCredentials: Array<{ credentialId: string; transports?: string[] }>
}> {
    return apiClient.post('/passkeys/create-intent', { orgId })
}

export async function verifyTempoAssertion(payload: {
    intentToken: string
    runId: string
    credentialId: string
    assertionResponse: AuthenticationResponseJSON
}): Promise<void> {
    await apiClient.post('/passkeys/verify-assertion', payload)
}
