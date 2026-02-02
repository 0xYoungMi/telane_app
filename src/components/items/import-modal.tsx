"use client"

import { useState, useRef } from "react"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { importItems } from "@/lib/api/runs"

interface ImportModalProps {
    runId: string
    isOpen: boolean
    onClose: () => void
    onSuccess: () => void
}

export function ImportModal({ runId, isOpen, onClose, onSuccess }: ImportModalProps) {
    const [file, setFile] = useState<File | null>(null)
    const [isImporting, setIsImporting] = useState(false)
    const fileInputRef = useRef<HTMLInputElement>(null)

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files.length > 0) {
            setFile(e.target.files[0])
        }
    }

    const handleImport = async () => {
        if (!file) return

        setIsImporting(true)
        try {
            await importItems(runId, file, 'advanced')
            await onSuccess()
            onClose()
        } catch (error) {
            console.error('Failed to import items:', error)
        } finally {
            setIsImporting(false)
        }
    }

    const handleClose = () => {
        setFile(null)
        onClose()
    }

    const resetFileInput = () => {
        setFile(null)
        if (fileInputRef.current) {
            fileInputRef.current.value = ""
        }
    }

    return (
        <Dialog open={isOpen} onOpenChange={(open: boolean) => {
            if (!open) {
                handleClose()
            }
        }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-lg font-semibold tempo-mono tracking-tight">Import Items from CSV</DialogTitle>
                    <DialogDescription className="text-[13px] tempo-muted">
                        Advanced Import: CSV must include columns payeeAddress, amount, purpose (required enum), and optional note. purpose must be a valid enum value. memo and metadata columns are not supported.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                    <div className="flex items-center gap-4">
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".csv"
                            onChange={handleFileChange}
                            className="flex-1 text-[13px] font-mono file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-[13px] file:font-medium file:bg-muted file:text-foreground hover:file:bg-muted/80 file:cursor-pointer cursor-pointer"
                        />
                        {file && (
                            <Button variant="ghost" size="sm" onClick={resetFileInput} className="text-[13px] text-muted-foreground hover:text-destructive cursor-pointer">
                                Clear
                            </Button>
                        )}
                    </div>
                    {file && (
                        <div className="text-[13px] font-mono tempo-muted">
                            Selected file: {file.name} ({(file.size / 1024).toFixed(2)} KB)
                        </div>
                    )}
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={handleClose} disabled={isImporting} className="tempo-btn-secondary cursor-pointer">
                        Cancel
                    </Button>
                    <Button onClick={handleImport} disabled={!file || isImporting} className="tempo-btn-primary cursor-pointer">
                        {isImporting ? "Importing..." : "Import"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
