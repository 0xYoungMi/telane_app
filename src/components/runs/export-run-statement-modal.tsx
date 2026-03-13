"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Loader2 } from "lucide-react"
import { createRunExportJob, downloadExportJobZip, type ExportJob } from "@/lib/api/runs"

interface ExportRunStatementModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    runId: string
}

export function ExportRunStatementModal({ open, onOpenChange, runId }: ExportRunStatementModalProps) {
    const [isGenerating, setIsGenerating] = useState(false)
    const [isDownloading, setIsDownloading] = useState(false)
    const [job, setJob] = useState<ExportJob | null>(null)
    const [filename, setFilename] = useState<string>("")
    const [error, setError] = useState<string | null>(null)

    const handleClose = () => {
        if (isGenerating || isDownloading) return
        setJob(null)
        setFilename("")
        setError(null)
        onOpenChange(false)
    }

    const handleGenerate = async () => {
        if (!runId || isGenerating) return
        setIsGenerating(true)
        setError(null)

        try {
            const nextJob = await createRunExportJob(runId)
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
    }

    const canDownload = Boolean(job?.id && !job?.error_code)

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
                                Output: payrun export ZIP (plan-based file set)
                            </div>
                            {job ? (
                                <div className="text-[12px] tempo-mono text-foreground/80">
                                    Job: {job.id}
                                </div>
                            ) : (
                                <div className="text-[12px] tempo-muted">
                                    No export job yet.
                                </div>
                            )}
                            {filename ? (
                                <div className="text-[12px] tempo-mono text-foreground/80">
                                    Ready: {filename}
                                </div>
                            ) : (
                                <div className="text-[12px] tempo-muted">
                                    No archive downloaded yet.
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
                                disabled={isGenerating || isDownloading}
                                className="h-8 px-3 tempo-text-action hover:bg-muted/50 cursor-pointer"
                            >
                                Cancel
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => void handleGenerate()}
                                disabled={isGenerating || isDownloading}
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
                                onClick={() => void handleDownload()}
                                disabled={!canDownload || isGenerating || isDownloading}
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
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
