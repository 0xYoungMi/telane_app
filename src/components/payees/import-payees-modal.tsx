"use client"

import { useRef, useState } from "react"
import { Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { importPayees } from "@/lib/api/payees"

interface ImportPayeesModalProps {
    orgId: string
    isOpen: boolean
    onClose: () => void
    onSuccess: (created: number) => Promise<void>
}

export function ImportPayeesModal({
    orgId,
    isOpen,
    onClose,
    onSuccess,
}: ImportPayeesModalProps) {
    const [file, setFile] = useState<File | null>(null)
    const [isImporting, setIsImporting] = useState(false)
    const [isValidating, setIsValidating] = useState(false)
    const [validationError, setValidationError] = useState<string | null>(null)
    const [importError, setImportError] = useState<string | null>(null)
    const fileInputRef = useRef<HTMLInputElement>(null)

    const parseCsvRow = (line: string): string[] => {
        const result: string[] = []
        let current = ""
        let inQuotes = false
        for (let i = 0; i < line.length; i += 1) {
            const char = line[i]
            if (char === "\"") {
                if (inQuotes && line[i + 1] === "\"") {
                    current += "\""
                    i += 1
                } else {
                    inQuotes = !inQuotes
                }
                continue
            }
            if (char === "," && !inQuotes) {
                result.push(current)
                current = ""
                continue
            }
            current += char
        }
        result.push(current)
        return result
    }

    const validateCsvFile = async (nextFile: File) => {
        setIsValidating(true)
        setValidationError(null)
        try {
            const text = await nextFile.text()
            const lines = text
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter((line) => line.length > 0)

            if (lines.length === 0) {
                setValidationError("CSV is empty")
                return
            }

            const header = parseCsvRow(lines[0]).map((col) => col.trim().toLowerCase())
            const col1 = header[0] ?? ""
            const col2 = header[1] ?? ""
            const col3 = header[2] ?? ""

            if (col1 !== "address") {
                setValidationError("Header column 1 must be address")
                return
            }

            if (col2 && col2 !== "label") {
                setValidationError("Header column 2 must be label or empty")
                return
            }

            if (col3 && col3 !== "tags") {
                setValidationError("Header column 3 must be tags or empty")
                return
            }

            if (col3 && col2 !== "label") {
                setValidationError("If tags exists, column 2 must be label")
                return
            }

            for (let i = 1; i < lines.length; i += 1) {
                const row = parseCsvRow(lines[i])
                const normalized = [row[0] ?? "", row[1] ?? "", row[2] ?? ""].map((v) => v.trim())
                const [address, label, tags] = normalized

                if (!address) {
                    setValidationError(`Row ${i + 1}: address is required`)
                    return
                }
                if (!/^0x[a-fA-F0-9]{40}$/.test(address)) {
                    setValidationError(`Row ${i + 1}: invalid address`)
                    return
                }
                if (label && label.length > 120) {
                    setValidationError(`Row ${i + 1}: label too long (max 120)`)
                    return
                }
                if (tags) {
                    const tagList = tags.split("|").map((tag) => tag.trim()).filter(Boolean)
                    if (tagList.length > 20) {
                        setValidationError(`Row ${i + 1}: tags exceed max count (20)`)
                        return
                    }
                    const tooLong = tagList.find((tag) => tag.length > 64)
                    if (tooLong) {
                        setValidationError(`Row ${i + 1}: tag too long (max 64)`)
                        return
                    }
                }
            }
        } finally {
            setIsValidating(false)
        }
    }

    const resetState = () => {
        setFile(null)
        setValidationError(null)
        setImportError(null)
        if (fileInputRef.current) {
            fileInputRef.current.value = ""
        }
    }

    const handleClose = () => {
        resetState()
        onClose()
    }

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const nextFile = event.target.files?.[0]
        if (!nextFile) return
        setFile(nextFile)
        setImportError(null)
        void validateCsvFile(nextFile).catch((error) => {
            console.error("Failed to validate CSV file:", error)
            setValidationError("Failed to read CSV")
            setIsValidating(false)
        })
    }

    const handleImport = async () => {
        if (!file) return
        setIsImporting(true)
        setImportError(null)
        try {
            const result = await importPayees({ orgId, file })
            await onSuccess(result.created)
            handleClose()
        } catch (error) {
            console.error("Failed to import payees:", error)
            setImportError("Import failed. Please check CSV and retry.")
        } finally {
            setIsImporting(false)
        }
    }

    return (
        <Dialog open={isOpen} onOpenChange={(open) => {
            if (!open) handleClose()
        }}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Import Payees</DialogTitle>
                <DialogDescription className="sr-only">
                    Upload a CSV file to import payees.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Import Payees</CardTitle>
                        <CardDescription className="tempo-text-body">
                            CSV columns: address, label (optional), tags (optional, &quot;|&quot; separated).
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6">
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".csv"
                            onChange={handleFileChange}
                            className="hidden"
                        />
                        <div className="flex items-center gap-3">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isImporting || isValidating}
                                className="tempo-btn-secondary cursor-pointer"
                            >
                                <Upload className="w-4 h-4 mr-2" />
                                Choose CSV
                            </Button>
                            {file ? (
                                <div className="min-w-0 text-[13px] font-mono tempo-muted">
                                    <span className="truncate">{file.name}</span>
                                    <span className="ml-2 text-[11px]">({(file.size / 1024).toFixed(2)} KB)</span>
                                </div>
                            ) : (
                                <div className="text-[13px] tempo-muted">No file selected</div>
                            )}
                            {file ? (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={resetState}
                                    className="text-[12px] tempo-muted hover:text-destructive cursor-pointer"
                                >
                                    Clear
                                </Button>
                            ) : null}
                        </div>
                        {validationError ? (
                            <div className="mt-3 text-[12px] text-destructive">{validationError}</div>
                        ) : null}
                        {!validationError && importError ? (
                            <div className="mt-3 text-[12px] text-destructive">{importError}</div>
                        ) : null}
                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex justify-end gap-3 w-full">
                        <Button
                            variant="ghost"
                            onClick={handleClose}
                            disabled={isImporting}
                            className="h-8 px-3 tempo-text-action hover:bg-muted/50 cursor-pointer"
                        >
                            Cancel
                        </Button>
                        <Button
                            onClick={handleImport}
                            disabled={!file || isImporting || isValidating || Boolean(validationError)}
                            className="h-8 px-3 tempo-btn-primary tempo-text-action cursor-pointer"
                        >
                            {isImporting ? "Importing..." : isValidating ? "Validating..." : "Import"}
                        </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
