"use client"

const mock = {
    documentId: "RSR-20260221-1e754cb5",
    reportTitle: "Run Summary Report",
    orgName: "Tempo Labs Payroll",
    runId: "1e754cb5-166f-4a1e-8af5-63ed7ade45ea",
    period: "2026-02-001",
    purpose: "Salary",
    status: "SETTLED",
    settledItems: "137 / 137",
    txStatus: "CONFIRMED",
    chainId: 42431,
    tokenSymbol: "USDC",
    chainLabel: "Tempo Mainnet",
    tokenDecimals: 6,
    totalAmountFormatted: "182,450.00 USDC",
    recipientCount: 137,
    payingWallet: "0x7A24f5bA7D8a82f8B57cD1A2B7eA53b06D6A5D3a",
    tokenAddress: "0xA0B86991c6218b36c1d19d4a2e9eb0ce3606eb48",
    toContract: "0x4f37D4cA7c0A94a1F97D960Ce0202Df14e3F2f50",
    txHash: "0xf43ea1e2a283f2f099f0f056b2b43e7440c04dc178e5a2cc8f9f930677527f7a",
    blockNumber: 5756599,
    blockTime: "2026-02-21 02:48:16 UTC",
    submittedAt: "2026-02-21 02:43:10 UTC",
    confirmedAt: "2026-02-21 02:48:17 UTC",
    createdAt: "2026-02-20 22:12:09 UTC",
    updatedAt: "2026-02-21 02:48:40 UTC",
    dataVersion: "run.summary.v1",
    createdBy: {
        name: "Irene Chen",
        email: "irene.chen@tempo.xyz",
    },
    executedBy: {
        name: "Noah Kim",
        email: "noah.kim@tempo.xyz",
    },
    signedBy: {
        name: "Noah Kim",
        email: "noah.kim@tempo.xyz",
    },
    exportedBy: {
        name: "Avery Liu",
        email: "avery.liu@tempo.xyz",
    },
    exportedAtUtc: "2026-02-21 03:51:12 UTC",
    timeline: [
        { label: "Run created", occurredAt: "2026-02-20 22:12:09 UTC" },
        { label: "Items imported and validated", occurredAt: "2026-02-20 22:19:31 UTC" },
        { label: "Execution submitted", occurredAt: "2026-02-21 02:43:10 UTC" },
        { label: "Transaction confirmed", occurredAt: "2026-02-21 02:48:17 UTC" },
        { label: "Run settled", occurredAt: "2026-02-21 02:48:40 UTC" },
    ],
}

function InfoRow({ label, value }: { label: string; value: string | number }) {
    return (
        <div className="-mx-4 md:-mx-6 px-4 md:px-6 flex items-start justify-between gap-4 border-b border-dashed border-[var(--tempo-border)] py-1.5 first:border-t first:[border-top-style:solid] last:border-b-0">
            <span className="text-[12px] tempo-muted pt-0.5">{label}</span>
            <span className="text-[12px] tempo-mono font-medium text-right leading-5 max-w-[72%] break-all">{value}</span>
        </div>
    )
}

function formatActor(actor: { name: string; email: string }): string {
    return `${actor.name} <${actor.email}>`
}

export default function RunSummaryReportPreviewPage() {
    const visibleTimeline = mock.timeline.slice(0, 5)
    const timelineSummary = `${visibleTimeline.length} of ${mock.timeline.length} events shown`

    return (
        <main className="min-h-screen bg-muted/30 px-4 py-6 md:px-6">
            <section className="mx-auto w-full max-w-[980px]">
                <header className="mb-4 preview-header">
                    <h1 className="tempo-text-card-title">Run Summary Report Preview</h1>
                    <p className="text-[12px] tempo-muted mt-1">Tempo-like layout preview with mock data (single-page PDF mode).</p>
                </header>

                <article className="report-sheet bg-background border border-[var(--tempo-border)] rounded-xl overflow-hidden">
                    <div className="report-section px-4 md:px-6 py-3.5 flex items-start justify-between gap-6">
                        <div className="min-w-0 shrink-0">
                            <div className="inline-flex flex-col items-end leading-none">
                                <span className="text-[40px] font-semibold tracking-tight">Payrun</span>
                                <div className="mt-1 inline-flex items-center gap-1.5">
                                    <span className="text-[14px] leading-none uppercase tracking-[0.08em] tempo-mono text-foreground/85">REPORT</span>
                                    <svg
                                        className="translate-y-[1px]"
                                        width="44"
                                        height="12"
                                        viewBox="0 0 44 12"
                                        fill="none"
                                        aria-hidden="true"
                                    >
                                        <line x1="4" y1="1" x2="44" y2="1" stroke="currentColor" strokeWidth="1.5" className="text-foreground/70" />
                                        <line x1="12" y1="6" x2="44" y2="6" stroke="currentColor" strokeWidth="1.5" className="text-foreground/70" />
                                        <line x1="20" y1="11" x2="44" y2="11" stroke="currentColor" strokeWidth="1.5" className="text-foreground/70" />
                                    </svg>
                                </div>
                                <span className="mt-1 text-[10px] tempo-mono tempo-muted">payrun.xyz</span>
                            </div>
                        </div>
                        <div className="min-w-0 flex-1 text-right">
                            <div className="mt-0.5">
                                <h2 className="text-[21px] leading-[1.08] font-semibold tracking-tight">{mock.reportTitle}</h2>
                                <p className="text-[11px] tempo-muted mt-1.5">{mock.orgName}</p>
                            </div>
                            <div className="mt-3 inline-grid gap-y-1.5 text-right">
                                <div className="inline-flex items-baseline justify-end gap-3">
                                    <span className="text-[10px] uppercase tracking-wider tempo-muted tempo-mono">Document ID</span>
                                    <span className="text-[11px] tempo-mono">{mock.documentId}</span>
                                </div>
                                <div className="inline-flex items-baseline justify-end gap-3">
                                    <span className="text-[10px] uppercase tracking-wider tempo-muted tempo-mono">Run ID</span>
                                    <span className="text-[11px] tempo-mono break-all">{mock.runId}</span>
                                </div>
                                <div className="inline-flex items-baseline justify-end gap-3">
                                    <span className="text-[10px] uppercase tracking-wider tempo-muted tempo-mono">Exported At</span>
                                    <span className="text-[11px] tempo-mono whitespace-nowrap">{mock.exportedAtUtc}</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="report-section tempo-t-border rounded-t-xl px-4 md:px-6 py-3">
                        <div className="-mx-4 md:-mx-6">
                            <div className="grid grid-cols-2">
                                <div className="px-4 md:px-6 py-2">
                                    <p className="text-[10px] uppercase tracking-wider tempo-muted tempo-mono">Total Amount</p>
                                    <p
                                        className="mt-1.5 text-[clamp(15px,2vw,20px)] leading-none tempo-mono font-semibold tracking-tight whitespace-nowrap"
                                        title={mock.totalAmountFormatted}
                                    >
                                        {mock.totalAmountFormatted}
                                    </p>
                                </div>
                                <div className="px-4 md:px-6 py-2">
                                    <p className="text-[10px] uppercase tracking-wider tempo-muted tempo-mono">Recipients</p>
                                    <p className="mt-1.5 text-[20px] leading-none tempo-mono font-semibold tracking-tight">{mock.recipientCount}</p>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 border-t border-dashed border-[var(--tempo-border)]">
                                <div className="px-4 md:px-6 py-2">
                                    <p className="text-[10px] uppercase tracking-wider tempo-muted tempo-mono">Token / Chain</p>
                                    <p className="mt-1.5 text-[16px] leading-none tempo-mono font-semibold tracking-tight">{mock.tokenSymbol} · {mock.chainLabel}</p>
                                </div>
                                <div className="px-4 md:px-6 py-2">
                                    <p className="text-[10px] uppercase tracking-wider tempo-muted tempo-mono">Run Status</p>
                                    <div className="mt-1.5 inline-flex h-6 items-center rounded-full border border-emerald-300 bg-transparent px-2.5 text-[11px] uppercase tracking-wide tempo-mono font-semibold text-emerald-700">
                                        {mock.status}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="report-section tempo-t-border rounded-t-xl px-4 md:px-6 py-3">
                        <h3 className="text-[11px] uppercase tracking-wider tempo-muted tempo-mono mb-1.5">Run Overview</h3>
                        <div className="grid grid-cols-1">
                            <InfoRow label="Period" value={mock.period} />
                            <InfoRow label="Purpose" value={mock.purpose} />
                            <InfoRow label="Chain" value={`${mock.chainLabel} (${mock.chainId})`} />
                            <InfoRow label="Token Symbol" value={mock.tokenSymbol} />
                            <InfoRow label="Token Decimals" value={mock.tokenDecimals} />
                            <InfoRow label="Payer Address" value={mock.payingWallet} />
                            <InfoRow label="Token Contract Address" value={mock.tokenAddress} />
                            <InfoRow label="Run Created At (UTC)" value={mock.createdAt} />
                            <InfoRow label="Run Updated At (UTC)" value={mock.updatedAt} />
                            <InfoRow label="Created By" value={formatActor(mock.createdBy)} />
                            <InfoRow label="Executed By" value={formatActor(mock.executedBy)} />
                            <InfoRow label="Signed By" value={formatActor(mock.signedBy)} />
                        </div>
                    </div>

                    <div className="report-section tempo-t-border rounded-t-xl px-4 md:px-6 py-3">
                        <h3 className="text-[11px] uppercase tracking-wider tempo-muted tempo-mono mb-1.5">Onchain Snapshot</h3>
                        <div className="grid grid-cols-1">
                            <InfoRow label="Tx Status" value={mock.txStatus} />
                            <InfoRow label="Transaction Hash" value={mock.txHash} />
                            <InfoRow label="From" value={mock.payingWallet} />
                            <InfoRow label="To" value={mock.toContract} />
                            <InfoRow label="Block Number" value={mock.blockNumber} />
                            <InfoRow label="Block Time" value={mock.blockTime} />
                            <InfoRow label="Submitted At" value={mock.submittedAt} />
                            <InfoRow label="Confirmed At" value={mock.confirmedAt} />
                        </div>
                    </div>

                    <div className="report-section tempo-t-border rounded-t-xl px-4 md:px-6 py-3">
                        <div className="flex items-center justify-between mb-1.5">
                            <h3 className="text-[11px] uppercase tracking-wider tempo-muted tempo-mono">Timeline</h3>
                            <span className="text-[10px] tempo-mono tempo-muted">{timelineSummary}</span>
                        </div>
                        <div className="-mx-4 md:-mx-6">
                            <ul className="space-y-0">
                                {visibleTimeline.map((event) => (
                                    <li
                                        key={`${event.label}-${event.occurredAt}`}
                                        className="px-4 md:px-6 grid grid-cols-[1fr_auto] items-center gap-3 border-b border-dashed border-[var(--tempo-border)] py-1.5 first:border-t first:[border-top-style:solid] last:border-b-0"
                                    >
                                        <span className="inline-flex items-center gap-2 min-w-0">
                                            <span className="h-1.5 w-1.5 rounded-full bg-foreground/70 shrink-0" />
                                            <span className="text-[12px] font-medium text-foreground truncate">{event.label}</span>
                                        </span>
                                        <span className="text-[11px] tempo-mono tempo-muted whitespace-nowrap">{event.occurredAt}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>

                    <footer className="report-section tempo-t-border rounded-t-xl px-4 md:px-6 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[10px] tempo-mono tempo-muted break-all">Generated by PAYRUN · payrun.xyz · {mock.exportedBy.name} &lt;{mock.exportedBy.email}&gt;</span>
                        <span className="text-[10px] tempo-mono tempo-muted whitespace-nowrap">{mock.exportedAtUtc} · {mock.dataVersion}</span>
                    </footer>
                </article>
            </section>

            <style jsx>{`
                .report-sheet {
                    box-sizing: border-box;
                    width: 100%;
                    max-width: 840px;
                    margin: 0 auto;
                }
                .report-section {
                    break-inside: avoid;
                    page-break-inside: avoid;
                }
                @media print {
                    @page {
                        size: A4 portrait;
                        margin: 10mm;
                    }
                    main {
                        background: #fff !important;
                        padding: 0 !important;
                    }
                    .preview-header {
                        display: none;
                    }
                    section {
                        max-width: none !important;
                        width: auto !important;
                    }
                    .report-sheet {
                        width: 190mm;
                        max-width: 190mm;
                        min-height: 277mm;
                        margin: 0 auto;
                        border: 1px solid var(--tempo-border);
                        border-radius: 10px;
                    }
                }
            `}</style>
        </main>
    )
}
