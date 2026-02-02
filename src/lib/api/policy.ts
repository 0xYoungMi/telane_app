import { apiClient } from "./client"
import { requestOnce } from "./request-bus"

export interface PublicPolicy {
    max_orgs_per_user: number
}

export async function fetchPublicPolicy(): Promise<PublicPolicy> {
    return requestOnce(
        'policy:public',
        () => apiClient.get<PublicPolicy>('/policy/public')
    )
}
