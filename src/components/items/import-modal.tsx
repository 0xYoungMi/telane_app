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

    const handleCancel = () => {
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
                handleCancel()
            }
        }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Import Items from CSV</DialogTitle>
                    <DialogDescription>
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
                            className="flex-1 text-sm file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-primary file:text-primary-foreground hover:file:bg-primary/90"
                        />
                        {file && (
                            <Button variant="ghost" size="sm" onClick={resetFileInput}>
                                Clear
                            </Button>
                        )}
                    </div>
                    {file && (
                        <div className="text-sm text-muted-foreground">
                            Selected file: {file.name} ({Math.round(file.size / 1024)} KB)
                        </div>
                    )}
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={handleCancel} disabled={isImporting}>
                        Cancel
                    </Button>
                    <Button onClick={handleImport} disabled={!file || isImporting}>
                        {isImporting ? "Importing..." : "Import"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
