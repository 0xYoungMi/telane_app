"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Loader2 } from "lucide-react"
import {
    createRunExportJobWithSelection,
    downloadExportJobZip,
    type ExportJob,
    type SelectableExportFileType,
} from "@/lib/api/runs"

interface ExportRunStatementModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    runId: string
}

const SELECTABLE_EXPORT_ITEMS: Array<{ type: SelectableExportFileType; label: string }> = [
    { type: "run_summary_report_pdf", label: "Run Summary" },
    { type: "run_items_report_pdf", label: "Run Items" },
    { type: "execution_trace_report_pdf", label: "Execution Trace" },
    { type: "onchain_proof_report_pdf", label: "On-chain Proof" },
    { type: "audit_event_log_report_pdf", label: "Audit Event Log" },
    { type: "change_diff_report_pdf", label: "Change Diff" },
    { type: "employee_payslip_pdf", label: "Employee Payslips" },
]

export function ExportRunStatementModal({ open, onOpenChange, runId }: ExportRunStatementModalProps) {
    const [isGenerating, setIsGenerating] = useState(false)
    const [isDownloading, setIsDownloading] = useState(false)
    const [job, setJob] = useState<ExportJob | null>(null)
    const [filename, setFilename] = useState<string>("")
    const [error, setError] = useState<string | null>(null)
    const [selectedItems, setSelectedItems] = useState<SelectableExportFileType[]>(
        SELECTABLE_EXPORT_ITEMS.map((item) => item.type),
    )

    const resetModalState = () => {
        setJob(null)
        setFilename("")
        setError(null)
        setSelectedItems(SELECTABLE_EXPORT_ITEMS.map((item) => item.type))
    }

    const handleClose = () => {
        if (isGenerating || isDownloading) return
        resetModalState()
        onOpenChange(false)
    }

    useEffect(() => {
        if (!open && !isGenerating && !isDownloading) {
            resetModalState()
        }
    }, [open, isGenerating, isDownloading])

    const handleToggleItem = (type: SelectableExportFileType) => {
        setSelectedItems((prev) => {
            if (prev.includes(type)) return prev.filter((item) => item !== type)
            return [...prev, type]
        })
    }
    const handleSelectAll = () => {
        setSelectedItems(SELECTABLE_EXPORT_ITEMS.map((item) => item.type))
    }
    const handleClearAll = () => {
        setSelectedItems([])
    }

    const handleGenerate = async () => {
        if (!runId || isGenerating) return
        if (selectedItems.length === 0) {
            setError("Select at least one export item before generating.")
            return
        }
        setIsGenerating(true)
        setError(null)

        try {
            const nextJob = await createRunExportJobWithSelection(runId, selectedItems)
            setJob(nextJob)
            setFilename(nextJob.zip_file_key ?? "")

            if (nextJob.error_code) {
                setError(nextJob.error_message || `Export failed (${nextJob.error_code})`)
            }
        } catch (err) {
            setJob(null)
            setFilename("")
            setError(err instanceof Error ? err.message : "Failed to create export job.")
        } finally {
            setIsGenerating(false)
        }
    }

    const handleDownload = async () => {
        if (!job?.id || isDownloading) return
        setIsDownloading(true)
        setError(null)

        try {
            const { blob, filename: nextFilename } = await downloadExportJobZip(job.id, job.zip_file_key)
            setFilename(nextFilename)

            const url = URL.createObjectURL(blob)
            const link = document.createElement("a")
            link.href = url
            link.download = nextFilename || `payrun_export_${runId}_${job.id}.zip`
            document.body.appendChild(link)
            link.click()
            document.body.removeChild(link)
            URL.revokeObjectURL(url)
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to download export archive.")
            setIsDownloading(false)
            return
        }
        setIsDownloading(false)
        resetModalState()
        onOpenChange(false)
    }

    const canDownload = Boolean(job?.id && !job?.error_code)
    const selectionDisabled = isGenerating || isDownloading || Boolean(job?.id)

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (!next) {
                    handleClose()
                    return
                }
                onOpenChange(true)
            }}
        >
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Export Statement</DialogTitle>
                <DialogDescription className="sr-only">Create export job and download run archive.</DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Export Archive</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Generate export job and download ZIP package.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6 space-y-3">
                            <div className="text-[12px] tempo-muted">
                                Output: payrun export ZIP
                            </div>
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-[11px] uppercase tracking-[0.08em] tempo-muted">
                                        Include files {selectedItems.length}/{SELECTABLE_EXPORT_ITEMS.length}
                                    </span>
                                    <div className="flex items-center gap-3">
                                        <button
                                            type="button"
                                            onClick={handleSelectAll}
                                            disabled={selectionDisabled}
                                            className="text-[11px] tempo-mono tempo-muted hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
                                        >
                                            Select all
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleClearAll}
                                            disabled={selectionDisabled}
                                            className="text-[11px] tempo-mono tempo-muted hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
                                        >
                                            Clear
                                        </button>
                                    </div>
                                </div>
                                <div className="max-h-[248px] overflow-auto">
                                    {SELECTABLE_EXPORT_ITEMS.map((item) => {
                                        const checked = selectedItems.includes(item.type)
                                        return (
                                            <label
                                                key={item.type}
                                                className="flex items-center gap-2.5 py-2 tempo-divider-dashed last:border-b-0 cursor-pointer select-none"
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => handleToggleItem(item.type)}
                                                    disabled={selectionDisabled}
                                                    className="h-3.5 w-3.5 accent-muted-foreground"
                                                />
                                                <span className="min-w-0">
                                                    <span
                                                        className={`block text-[13px] leading-[1.25] ${
                                                            checked ? "text-foreground/90" : "tempo-muted"
                                                        }`}
                                                    >
                                                        {item.label}
                                                    </span>
                                                </span>
                                            </label>
                                        )
                                    })}
                                </div>
                            </div>
                            <div className="flex items-start gap-1.5 text-[12px]">
                                <span className="tempo-muted shrink-0">Job ID:</span>
                                <span className="tempo-mono text-foreground/80 break-all">{job?.id ?? "-"}</span>
                            </div>
                            <div className="flex items-start gap-1.5 text-[12px]">
                                <span className="tempo-muted shrink-0">Archive:</span>
                                <span className="tempo-mono text-foreground/80 break-all flex-1">{filename || "-"}</span>
                            </div>
                            <div className="text-[12px] tempo-muted">
                                ZIP generation typically takes 1-5 minutes depending on how many export items you select.
                            </div>
                            {error ? <div className="text-[12px] text-destructive">{error}</div> : null}
                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex justify-end gap-3 w-full">
                            <Button
                                variant="ghost"
                                onClick={handleClose}
                                disabled={isGenerating || isDownloading}
                                className="h-8 px-3 tempo-text-action hover:bg-muted/50 cursor-pointer"
                            >
                                Cancel
                            </Button>
                            {!canDownload ? (
                                <Button
                                    onClick={() => void handleGenerate()}
                                    disabled={isGenerating || isDownloading}
                                    className="h-8 px-3 tempo-btn-primary tempo-text-action cursor-pointer"
                                >
                                    {isGenerating ? (
                                        <>
                                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                            Exporting...
                                        </>
                                    ) : (
                                        "Export"
                                    )}
                                </Button>
                            ) : (
                                <Button
                                    onClick={() => void handleDownload()}
                                    disabled={isGenerating || isDownloading}
                                    className="h-8 px-3 tempo-btn-primary tempo-text-action cursor-pointer"
                                >
                                    {isDownloading ? (
                                        <>
                                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                            Downloading...
                                        </>
                                    ) : (
                                        "Download"
                                    )}
                                </Button>
                            )}
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
