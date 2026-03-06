"use client"

import { useState, useRef } from "react"
import { Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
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
    const [isValidating, setIsValidating] = useState(false)
    const [validationError, setValidationError] = useState<string | null>(null)
    const [importError, setImportError] = useState<string | null>(null)
    const fileInputRef = useRef<HTMLInputElement>(null)

    const parseCsvRow = (line: string): string[] => {
        const result: string[] = []
        let current = ''
        let inQuotes = false

        for (let i = 0; i < line.length; i += 1) {
            const char = line[i]
            if (char === '"') {
                if (inQuotes && line[i + 1] === '"') {
                    current += '"'
                    i += 1
                } else {
                    inQuotes = !inQuotes
                }
                continue
            }
            if (char === ',' && !inQuotes) {
                result.push(current)
                current = ''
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
                setValidationError('CSV is empty')
                return
            }

            const header = parseCsvRow(lines[0]).map((col) => col.trim())
            const headerLower = header.map((col) => col.toLowerCase())

            if (headerLower[0] !== 'payeeaddress' || headerLower[1] !== 'amount') {
                setValidationError('Header must start with payeeAddress, amount')
                return
            }

            const header3 = headerLower[2] ?? ''
            const header4 = headerLower[3] ?? ''
            const allowedOptional = new Set(['', 'reference', 'note'])

            if (header3 === 'purpose' || header4 === 'purpose') {
                setValidationError('Header "purpose" is not supported')
                return
            }

            if (!allowedOptional.has(header3) || !allowedOptional.has(header4)) {
                setValidationError('Header columns 3-4 must be reference or note (optional)')
                return
            }

            if (header3 === 'note' && header4) {
                setValidationError('If column 3 is note, column 4 must be empty')
                return
            }

            for (let i = 1; i < lines.length; i += 1) {
                const row = parseCsvRow(lines[i])
                const normalized = [row[0] ?? '', row[1] ?? '', row[2] ?? '', row[3] ?? ''].map((v) => v.trim())
                const [payeeAddress, amount, reference, note] = normalized

                if (!payeeAddress || !amount) {
                    setValidationError(`Row ${i + 1}: payeeAddress and amount are required`)
                    return
                }

                if (!/^0x[0-9a-fA-F]{40}$/.test(payeeAddress)) {
                    setValidationError(`Row ${i + 1}: invalid payeeAddress`)
                    return
                }

                if (!/^[0-9]+(\.[0-9]+)?$/.test(amount)) {
                    setValidationError(`Row ${i + 1}: amount must be a positive number`)
                    return
                }

                if (reference && reference.length > 128) {
                    setValidationError(`Row ${i + 1}: reference too long (max 128)`)
                    return
                }

                if (note && note.length > 512) {
                    setValidationError(`Row ${i + 1}: note too long (max 512)`)
                    return
                }
            }
        } finally {
            setIsValidating(false)
        }
    }

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files.length > 0) {
            const nextFile = e.target.files[0]
            setFile(nextFile)
            setImportError(null)
            validateCsvFile(nextFile).catch((error) => {
                console.error('Failed to validate CSV file:', error)
                setValidationError('Failed to read CSV')
                setIsValidating(false)
            })
        }
    }

    const handleImport = async () => {
        if (!file) return

        setIsImporting(true)
        try {
            await importItems(runId, file, 'advanced')
            await onSuccess()
            resetFileInput()
            onClose()
        } catch (error) {
            console.error('Failed to import items:', error)
            setImportError('Import failed. Please try again.')
        } finally {
            setIsImporting(false)
        }
    }

    const handleClose = () => {
        onClose()
    }

    const resetFileInput = () => {
        setFile(null)
        setValidationError(null)
        setImportError(null)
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
            <DialogContent
                showCloseButton={false}
                className="p-0 border-none bg-transparent shadow-none max-w-none w-full"
                onInteractOutside={(event) => {
                    if (isImporting || isValidating) {
                        event.preventDefault()
                    }
                }}
            >
                <DialogTitle className="sr-only">Import Items</DialogTitle>
                <DialogDescription className="sr-only">
                    Upload a CSV file to import payroll items.
                </DialogDescription>
                <Card className="w-full max-w-md tempo-popover shadow-none">
                    <CardHeader className="py-1 px-4">
                        <CardTitle className="tempo-text-card-title">Import Items</CardTitle>
                        <CardDescription className="text-[13px] tempo-muted">
                            CSV columns: payeeAddress, amount, reference (optional), note (optional).
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="pt-6 px-4 tempo-t-border rounded-t-xl">
                        <div className="">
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
                                {file && (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={resetFileInput}
                                        className="text-[12px] text-muted-foreground hover:text-destructive cursor-pointer"
                                    >
                                        Clear
                                    </Button>
                                )}
                            </div>
                            {validationError && (
                                <div className="mt-3 text-[12px] text-destructive">
                                    {validationError}
                                </div>
                            )}
                            {!validationError && importError && (
                                <div className="mt-3 text-[12px] text-destructive">
                                    {importError}
                                </div>
                            )}
                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-4 pt-4 flex items-center justify-end gap-3">
                        <Button variant="outline" onClick={handleClose} disabled={isImporting} className="tempo-btn-secondary cursor-pointer">
                            Cancel
                        </Button>
                        <Button
                            onClick={handleImport}
                            disabled={!file || isImporting || isValidating || Boolean(validationError)}
                            className="tempo-btn-primary cursor-pointer"
                        >
                            {isImporting ? "Importing..." : isValidating ? "Validating..." : "Import"}
                        </Button>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
