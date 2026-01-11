import { Organization } from "./api/org"

const CURRENT_ORG_KEY = 'payrun_current_org_id'

export function getCurrentOrgId(): string | null {
    if (typeof window === 'undefined') return null
    return localStorage.getItem(CURRENT_ORG_KEY)
}

export function setCurrentOrgId(orgId: string): void {
    if (typeof window === 'undefined') return
    localStorage.setItem(CURRENT_ORG_KEY, orgId)
}

export function getInitialCurrentOrg(orgs: Organization[]): string | null {
    // First try to get from localStorage
    const stored = getCurrentOrgId()
    if (stored && orgs.some(org => org.id === stored)) {
        return stored
    }

    // If no valid stored org, use first org
    if (orgs.length > 0) {
        const firstOrg = orgs[0]
        setCurrentOrgId(firstOrg.id)
        return firstOrg.id
    }

    return null
}
