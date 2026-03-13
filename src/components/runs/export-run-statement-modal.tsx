"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Loader2 } from "lucide-react"
import { generateRunPdf } from "@/lib/api/runs"

interface ExportRunStatementModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    runId: string
}

export function ExportRunStatementModal({ open, onOpenChange, runId }: ExportRunStatementModalProps) {
    const [isGenerating, setIsGenerating] = useState(false)
    const [pdfBlob, setPdfBlob] = useState<Blob | null>(null)
    const [filename, setFilename] = useState<string>("")
    const [error, setError] = useState<string | null>(null)

    const handleClose = () => {
        if (isGenerating) return
        setPdfBlob(null)
        setFilename("")
        setError(null)
        onOpenChange(false)
    }

    const handleGenerate = async () => {
        if (!runId || isGenerating) return
        setIsGenerating(true)
        setError(null)

        try {
            // const { blob, filename: nextFilename } = await generateRunPdf(runId, "run_summary_report_pdf")
            // const { blob, filename: nextFilename } = await generateRunPdf(runId, "run_items_report_pdf")
            // const { blob, filename: nextFilename } = await generateRunPdf(runId, "execution_trace_report_pdf")
            // const { blob, filename: nextFilename } = await generateRunPdf(runId, "onchain_proof_report_pdf")
            // const { blob, filename: nextFilename } = await generateRunPdf(runId, "audit_event_log_report_pdf")
            // const { blob, filename: nextFilename } = await generateRunPdf(runId, "employee_payslip_pdf")
            const { blob, filename: nextFilename } = await generateRunPdf(runId, "change_diff_report_pdf")
            setPdfBlob(blob)
            setFilename(nextFilename)
        } catch (err) {
            setPdfBlob(null)
            setFilename("")
            setError(err instanceof Error ? err.message : "Failed to generate PDF.")
        } finally {
            setIsGenerating(false)
        }
    }

    const handleDownload = () => {
        if (!pdfBlob) return
        const url = URL.createObjectURL(pdfBlob)
        const link = document.createElement("a")
        link.href = url
        link.download = filename || `run_items_report_pdf-${runId}.pdf`
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        URL.revokeObjectURL(url)
    }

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
                <DialogDescription className="sr-only">Generate and download the run statement PDF.</DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Export PDF</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Generate `run_items_report_pdf` for template QA.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6 space-y-3">
                            <div className="text-[12px] tempo-muted">
                                Output: run_items_report_pdf
                            </div>
                            {filename ? (
                                <div className="text-[12px] tempo-mono text-foreground/80">
                                    Ready: {filename}
                                </div>
                            ) : (
                                <div className="text-[12px] tempo-muted">
                                    No file generated yet.
                                </div>
                            )}
                            {error ? <div className="text-[12px] text-destructive">{error}</div> : null}
                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex justify-end gap-3 w-full">
                            <Button
                                variant="ghost"
                                onClick={handleClose}
                                disabled={isGenerating}
                                className="h-8 px-3 tempo-text-action hover:bg-muted/50 cursor-pointer"
                            >
                                Cancel
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => void handleGenerate()}
                                disabled={isGenerating}
                                className="h-8 px-3 tempo-btn-secondary tempo-text-action cursor-pointer"
                            >
                                {isGenerating ? (
                                    <>
                                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                        Generating...
                                    </>
                                ) : (
                                    "Generate"
                                )}
                            </Button>
                            <Button
                                onClick={handleDownload}
                                disabled={!pdfBlob || isGenerating}
                                className="h-8 px-3 tempo-btn-primary tempo-text-action cursor-pointer"
                            >
                                Download
                            </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
