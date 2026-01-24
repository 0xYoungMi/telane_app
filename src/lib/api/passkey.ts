import { apiClient } from "./client"
import type {
    PublicKeyCredentialCreationOptionsJSON,
    RegistrationResponseJSON,
} from '@simplewebauthn/types'


export async function getRegistrationOptions(): Promise<{ options: PublicKeyCredentialCreationOptionsJSON; regToken: string }> {
    return apiClient.get<{ options: PublicKeyCredentialCreationOptionsJSON; regToken: string }>('/passkeys/registration-options')
}

export async function registerPasskey(regToken: string, attestationResponse: RegistrationResponseJSON): Promise<void> {
    await apiClient.post('/passkeys/register', {
        regToken,
        attestationResponse,
    })
}

export async function hasActivePasskey(): Promise<boolean> {
    // TODO: replace with backend implementation
    return false
}
