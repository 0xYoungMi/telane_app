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

interface RemoveSelectedItemsModalProps {
    isOpen: boolean
    onOpenChange: (open: boolean) => void
    onConfirm: () => void
    isRemoving: boolean
    selectedCount: number
    showTrigger?: boolean
}

export function RemoveSelectedItemsModal({
    isOpen,
    onOpenChange,
    onConfirm,
    isRemoving,
    selectedCount,
    showTrigger = true,
}: RemoveSelectedItemsModalProps) {
    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            {showTrigger && (
                <Button
                    variant="ghost"
                    size="sm"
                    disabled={isRemoving || selectedCount === 0}
                    onClick={() => onOpenChange(true)}
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                >
                    Remove ({selectedCount})
                </Button>
            )}
            <DialogContent showCloseButton={false}>
                <DialogHeader>
                    <DialogTitle>Remove selected items</DialogTitle>
                    <DialogDescription>
                        This will permanently remove {selectedCount} selected draft item{selectedCount > 1 ? "s" : ""}.
                        Executed items will not be affected.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={isRemoving}
                        className="cursor-pointer"
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="destructive"
                        onClick={onConfirm}
                        disabled={isRemoving || selectedCount === 0}
                        className="cursor-pointer"
                    >
                        {isRemoving ? "Removing..." : `Remove (${selectedCount})`}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

