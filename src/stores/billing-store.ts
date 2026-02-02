import { create } from 'zustand'

// Types matching backend response
export const PlanType = {
    Free: 'free',
    Pro: 'pro',
    Unlimited: 'unlimited'
} as const

export type PlanType =
    typeof PlanType[keyof typeof PlanType]

// Run / Payroll
export type RunCapability =
    | 'run:create'
    | 'run:cancel'
    | 'run:delete_draft'
    | 'run:reinspect'

// Payroll Items
export type ItemCapability =
    | 'item:create'
    | 'item:update'
    | 'item:delete'
    | 'item:bulk_import'

// Token / Asset / Wallet
export type AssetCapability =
    | 'asset:custom_token'
    | 'asset:multi_asset'

// Export / Report
export type ExportCapability =
    | 'export:run'
    | 'export:items'
    | 'export:audit_report'

// Advanced Execution / Tempo
export type AdvancedExecutionCapability =
    | 'advanced:batch_call'
    | 'advanced:custom_metadata'
    | 'advanced:fee_token'
    | 'advanced:fee_sponsorship'
    | 'advanced:access_keys'
    | 'advanced:concurrent_tx'
    | 'advanced:scheduled_tx'
    | 'advanced:priority_lane'
    | 'advanced:blockspace'
    | 'advanced:tip403_transfer_policy'
    | 'advanced:tip1004_permit'

// Org Governance
export type OrgGovernanceCapability =
    | 'org:approve_join_request'
    | 'org:invite_member'
    | 'org:remove_member'
    | 'org:update_member_role'

// Billing
export type BillingCapability =
    | 'billing:view'
    | 'billing:change_plan'
    | 'billing:top_up'

export type BooleanCapability =
    | RunCapability
    | ItemCapability
    | AssetCapability
    | ExportCapability
    | AdvancedExecutionCapability
    | OrgGovernanceCapability
    | BillingCapability

export type QuotaCapability =
    | 'quota:max_items_per_run'
    | 'quota:max_runs_per_month'
    | 'quota:max_recipients_per_month'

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
