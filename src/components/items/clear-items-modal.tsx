"use client"

import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Eraser } from "lucide-react"

interface ClearItemsModalProps {
    isOpen: boolean
    onOpenChange: (open: boolean) => void
    onConfirm: () => void
    isClearing: boolean
    isExecutionInProgress: boolean
    showTrigger?: boolean
}

export function ClearItemsModal({
    isOpen,
    onOpenChange,
    onConfirm,
    isClearing,
    isExecutionInProgress,
    showTrigger = true,
}: ClearItemsModalProps) {
    return (
        <Dialog
            open={isOpen}
            onOpenChange={onOpenChange}
        >
            {showTrigger && (
                <Button
                    onClick={() => onOpenChange(true)}
                    variant="ghost"
                    size="sm"
                    disabled={isClearing || isExecutionInProgress}
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                >
                    <Eraser className="w-4 h-4 mr-2" />
                    Clear Items
                </Button>
            )}
            <DialogContent showCloseButton={false}>
                <DialogHeader>
                    <DialogTitle>Clear all items</DialogTitle>
                    <DialogDescription>
                        This will permanently remove all draft items in this run. Executed items will not be affected.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={isClearing}
                        className="cursor-pointer"
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={onConfirm}
                        disabled={isClearing}
                        variant="destructive"
                        className="cursor-pointer"
                    >
                        {isClearing ? "Clearing..." : "Clear All"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
