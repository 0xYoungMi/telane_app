import { Button } from "./button"
import { ChevronLeft, ChevronRight } from "lucide-react"

interface PaginationSimpleProps {
    currentPage: number
    totalPages?: number
    hasNext: boolean
    hasPrev: boolean
    onPageChange: (page: number) => void
    isLoading?: boolean
}

export function PaginationSimple({
    currentPage,
    totalPages,
    hasNext,
    hasPrev,
    onPageChange,
    isLoading
}: PaginationSimpleProps) {
    return (
        <div className="flex items-center justify-end gap-2 py-4">
            <div className="text-xs text-muted-foreground mr-2">
                Page {currentPage} {totalPages ? `of ${totalPages}` : ''}
            </div>
            <div className="flex items-center gap-1">
                <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => onPageChange(currentPage - 1)}
                    disabled={!hasPrev || isLoading}
                >
                    <ChevronLeft className="h-4 w-4" />
                    <span className="sr-only">Previous page</span>
                </Button>
                <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => onPageChange(currentPage + 1)}
                    disabled={!hasNext || isLoading}
                >
                    <ChevronRight className="h-4 w-4" />
                    <span className="sr-only">Next page</span>
                </Button>
            </div>
        </div>
    )
}
