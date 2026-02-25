import { create } from 'zustand'

// Types matching backend response
export const PlanType = {
    Free: 'free',
    Pro: 'pro',
    Unlimited: 'unlimited'
} as const

export type PlanType =
    typeof PlanType[keyof typeof PlanType]

// Payroll Items
export type ItemCapability =
    | 'item:bulk_import'

// Token / Asset / Wallet
export type AssetCapability =
    | 'asset:custom_token'
    | 'asset:multi_asset'

// Advanced Execution / Tempo
export type AdvancedExecutionCapability =
    | 'advanced:batch_call'
    | 'advanced:custom_metadata'
    | 'advanced:fee_token'
    | 'advanced:fee_sponsorship'
    | 'advanced:access_keys'
    | 'advanced:concurrent_tx'
    | 'advanced:scheduled_tx'
    | 'advanced:tip1004_permit'

// Org Governance
export type OrgGovernanceCapability =
    | 'org:member_management'

// Workflow
export type WorkflowCapability =
    | 'workflow:maker_checker'

// Policy
export type PolicyCapability =
    | 'policy:spending_limit'
    | 'policy:asset_allowlist'
    | 'policy:address_allowlist'

// Integration
export type IntegrationCapability =
    | 'integration:api_access'

// Audit
export type AuditCapability =
    | 'audit:export_csv'
    | 'audit:immutable_logs'
    | 'audit:legal_evidence_package'

export type BooleanCapability =
    | ItemCapability
    | AssetCapability
    | AdvancedExecutionCapability
    | OrgGovernanceCapability
    | WorkflowCapability
    | PolicyCapability
    | IntegrationCapability
    | AuditCapability

export type QuotaCapability =
    | 'quota:max_items_per_run'
    | 'quota:max_runs_per_month'
    | 'quota:max_transaction_amount'
    | 'quota:max_run_amount'

export type PlanCapabilities = {
    [K in BooleanCapability]: boolean
} & {
    [K in QuotaCapability]: number
}

export interface BillingSnapshot {
    plan: PlanType
    capabilities: PlanCapabilities
    quotaUsage: {
        runs: number
    }
    period: {
        start: string // JSON date string
        end: string // JSON date string
    }
}

interface BillingStoreState {
    billingSnapshot: BillingSnapshot | null
    billingLoaded: boolean
    error?: string

    setBillingSnapshot: (snapshot: BillingSnapshot) => void
    clearBilling: () => void
    setBillingLoaded: (loaded: boolean) => void
    setError: (error: string | undefined) => void
}

// Org-scoped billing store factory
export const createOrgBillingStore = () => {
    return create<BillingStoreState>()((set) => ({
        billingSnapshot: null,
        billingLoaded: false,
        error: undefined,

        setBillingSnapshot: (snapshot: BillingSnapshot) => set({ billingSnapshot: snapshot }),
        clearBilling: () => set({ billingSnapshot: null, billingLoaded: false, error: undefined }),
        setBillingLoaded: (loaded: boolean) => set({ billingLoaded: loaded }),
        setError: (error: string | undefined) => set({ error }),
    }))
}
