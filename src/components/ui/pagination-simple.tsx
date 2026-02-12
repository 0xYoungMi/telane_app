import { Button } from "./button"
import type { ReactNode } from "react"

interface PaginationSimpleProps {
    currentPage: number
    totalPages?: number
    hasNext: boolean
    hasPrev: boolean
    onPageChange: (page: number) => void
    isLoading?: boolean
    rightContent?: ReactNode
}

export function PaginationSimple({
    currentPage,
    totalPages,
    hasNext,
    hasPrev,
    onPageChange,
    isLoading,
    rightContent
}: PaginationSimpleProps) {
    const normalizedTotalPages = totalPages && totalPages > 0 ? totalPages : undefined
    const isFirstDisabled = !hasPrev || isLoading || currentPage <= 1
    const isLastDisabled = !hasNext || isLoading || !normalizedTotalPages

    return (
        <div className="flex items-center justify-between py-3">
            <div className="flex items-center gap-2">
                <Button
                    variant="outline"
                    size="icon"
                    className="h-6 w-6 rounded-full border-[var(--tempo-border)] bg-transparent shadow-none hover:bg-muted/20 cursor-pointer"
                    onClick={() => onPageChange(1)}
                    disabled={isFirstDisabled}
                >
                    <svg viewBox="0 0 24 24" width="1.2em" height="1.2em" className="size-[14px]"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m17 18l-6-6l6-6M7 6v12"></path></svg>
                    <span className="sr-only">First page</span>
                </Button>
                <Button
                    variant="outline"
                    size="icon"
                    className="h-6 w-6 rounded-full border-[var(--tempo-border)] bg-transparent shadow-none hover:bg-muted/20 cursor-pointer"
                    onClick={() => onPageChange(currentPage - 1)}
                    disabled={!hasPrev || isLoading}
                >
                    <svg viewBox="0 0 24 24" width="1.2em" height="1.2em" className="size-[14px]"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m15 18l-6-6l6-6"></path></svg>
                    <span className="sr-only">Previous page</span>
                </Button>
                <div className="px-2 text-[12px] leading-none">
                    <span className="text-[12px] font-medium text-foreground/90">{currentPage}</span>
                    {normalizedTotalPages ? (
                        <span className="text-[12px] font-normal text-foreground/55">{` of ${normalizedTotalPages.toLocaleString()}`}</span>
                    ) : null}
                </div>
                <Button
                    variant="outline"
                    size="icon"
                    className="h-6 w-6 rounded-full border-[var(--tempo-border)] bg-transparent shadow-none hover:bg-muted/20 cursor-pointer"
                    onClick={() => onPageChange(currentPage + 1)}
                    disabled={!hasNext || isLoading}
                >
                    <svg viewBox="0 0 24 24" width="1.2em" height="1.2em" className="size-[14px]"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m9 18l6-6l-6-6"></path></svg>
                    <span className="sr-only">Next page</span>
                </Button>
                <Button
                    variant="outline"
                    size="icon"
                    className="h-6 w-6 rounded-full border-[var(--tempo-border)] bg-transparent shadow-none hover:bg-muted/20 cursor-pointer"
                    onClick={() => normalizedTotalPages && onPageChange(normalizedTotalPages)}
                    disabled={isLastDisabled}
                >
                    <svg viewBox="0 0 24 24" width="1.2em" height="1.2em" className="size-[14px]"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m7 18l6-6l-6-6m10 0v12"></path></svg>
                    <span className="sr-only">Last page</span>
                </Button>
            </div>
            {rightContent ? (
                <div className="text-[12px]">
                    {rightContent}
                </div>
            ) : null}
        </div>
    )
}
