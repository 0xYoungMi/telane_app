"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { CopyButton } from "@/components/common/copy-button"
import { PaginationSimple } from "@/components/ui/pagination-simple"
import { Loader2 } from "lucide-react"
import { AddAllowlistTokenModal, type NewAllowlistTokenInput } from "@/components/settings/add-allowlist-token-modal"
import { useOrgStore } from "@/stores/use-org-store"
import { useToastStore } from "@/stores/toast-store"
import { addOrgSupportedToken, listOrgSupportedTokens, removeOrgSupportedToken } from "@/lib/api/org"

type AllowlistToken = {
    id: string
    symbol: string
    address: string
    decimals: number
}

const TOKENS_PER_PAGE = 10

export default function AssetAllowlistPage() {
    const router = useRouter()
    const { currentOrgId } = useOrgStore()
    const pushToast = useToastStore((state) => state.pushToast)
    const [tokens, setTokens] = useState<AllowlistToken[]>([])
    const [isAddTokenModalOpen, setIsAddTokenModalOpen] = useState(false)
    const [isLoading, setIsLoading] = useState(false)
    const [isAdding, setIsAdding] = useState(false)
    const [removingTokenId, setRemovingTokenId] = useState<string | null>(null)
    const [currentPage, setCurrentPage] = useState(1)
    const [hasNext, setHasNext] = useState(false)
    const [refreshKey, setRefreshKey] = useState(0)
    const latestRequestIdRef = useRef(0)
    const lastOrgIdRef = useRef<string | null>(null)

    const loadTokens = useCallback(async (orgId: string, page: number) => {
        const requestId = ++latestRequestIdRef.current
        setIsLoading(true)
        try {
            const offset = (page - 1) * TOKENS_PER_PAGE
            const res = await listOrgSupportedTokens(orgId, {
                limit: TOKENS_PER_PAGE,
                offset,
            })
            if (requestId !== latestRequestIdRef.current) {
                return { count: 0, hasMore: false }
            }
            setTokens(
                res.items.map((item) => ({
                    id: item.id,
                    symbol: item.symbol,
                    address: item.address,
                    decimals: item.decimals,
                })),
            )
            setHasNext(res.hasMore)
            return { count: res.items.length, hasMore: res.hasMore }
        } catch (error) {
            if (requestId !== latestRequestIdRef.current) {
                return { count: 0, hasMore: false }
            }
            setTokens([])
            setHasNext(false)
            pushToast({
                tone: "error",
                title: "Failed to load allowlist tokens",
                description: error instanceof Error ? error.message : "Please try again.",
            })
            return { count: 0, hasMore: false }
        } finally {
            if (requestId === latestRequestIdRef.current) {
                setIsLoading(false)
            }
        }
    }, [pushToast])

    useEffect(() => {
        if (!currentOrgId) {
            setTokens([])
            setHasNext(false)
            lastOrgIdRef.current = null
            return
        }

        if (lastOrgIdRef.current !== currentOrgId && currentPage !== 1) {
            lastOrgIdRef.current = currentOrgId
            setCurrentPage(1)
            return
        }

        lastOrgIdRef.current = currentOrgId
        void loadTokens(currentOrgId, currentPage)
    }, [currentOrgId, currentPage, refreshKey, loadTokens])

    const handleAddToken = async (input: NewAllowlistTokenInput) => {
        if (!currentOrgId || isAdding) return
        setIsAdding(true)
        try {
            await addOrgSupportedToken(currentOrgId, {
                chainId: 42431,
                symbol: input.symbol,
                tokenAddress: input.address,
                decimals: input.decimals,
            })
            pushToast({
                tone: "success",
                title: "Token added",
                description: `${input.symbol} added to asset allowlist.`,
            })
        } catch (error) {
            throw error
        } finally {
            setIsAdding(false)
        }

        if (currentPage !== 1) {
            setCurrentPage(1)
            return
        }
        setRefreshKey((prev) => prev + 1)
    }

    const handleRemoveToken = async (tokenId: string, symbol: string) => {
        if (!currentOrgId || removingTokenId) return
        setRemovingTokenId(tokenId)
        try {
            await removeOrgSupportedToken(currentOrgId, tokenId)
            pushToast({
                tone: "success",
                title: "Token removed",
                description: `${symbol} removed from asset allowlist.`,
            })
            if (currentPage > 1 && tokens.length === 1) {
                setCurrentPage((prev) => Math.max(1, prev - 1))
                return
            }
            setRefreshKey((prev) => prev + 1)
        } catch (error) {
            pushToast({
                tone: "error",
                title: "Failed to remove token",
                description: error instanceof Error ? error.message : "Please try again.",
            })
        } finally {
            setRemovingTokenId(null)
        }
    }

    return (
        <Layout>
            <div>
                <div className="flex items-center justify-between p-4 bg-background">
                    <h1 className="tempo-text-card-title">Asset Allowlist</h1>
                    <div className="inline-flex items-center gap-2">
                        <Button
                            variant="outline"
                            className="tempo-btn-secondary h-9 px-3 cursor-pointer"
                            onClick={() => router.push("/settings")}
                        >
                            Back
                        </Button>
                        <Button
                            className="tempo-btn-primary h-9 px-3 cursor-pointer"
                            disabled={!currentOrgId || isAdding}
                            onClick={() => setIsAddTokenModalOpen(true)}
                        >
                            Add Token
                        </Button>
                    </div>
                </div>

                <Table className="w-full table-fixed border-separate border-spacing-0 text-sm">
                    <TableHeader className="[&_tr]:border-none">
                        <TableRow className="hover:bg-transparent border-none">
                            <TableHead className="px-4 h-10 w-[180px] text-[13px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] first:rounded-tl-xl">
                                Symbol
                            </TableHead>
                            <TableHead className="px-4 h-10 text-[13px] tempo-mono tempo-muted border-t border-[var(--tempo-border)]">
                                Contract
                            </TableHead>
                            <TableHead className="px-4 h-10 w-[180px] text-right text-[13px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] last:rounded-tr-xl">
                                Actions
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody className="[&_tr]:border-none">
                        {tokens.length === 0 ? (
                            <TableRow className="h-12 border-none hover:bg-transparent">
                                <TableCell
                                    colSpan={3}
                                    className="text-center tempo-muted py-12 border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl"
                                >
                                    {isLoading ? (
                                        <span className="inline-flex items-center gap-2">
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                            Loading allowlist tokens...
                                        </span>
                                    ) : (
                                        "No allowlisted tokens"
                                    )}
                                </TableCell>
                            </TableRow>
                        ) : (
                            tokens.map((token, index) => (
                                <TableRow key={token.id} className="h-12 border-none hover:bg-transparent">
                                    <TableCell className={`px-4 text-[13px] ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : "border-t border-dashed border-[var(--tempo-border)]"}`}>
                                        {token.symbol}
                                    </TableCell>
                                    <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : "border-t border-dashed border-[var(--tempo-border)]"}`}>
                                        <div className="inline-flex items-center gap-2">
                                            <span className="font-mono text-[13px] tempo-muted break-all">
                                                {token.address}
                                            </span>
                                            <CopyButton value={token.address} ariaLabel="Copy token contract" title="Copy token contract" />
                                        </div>
                                    </TableCell>
                                    <TableCell className={`px-4 text-right ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : "border-t border-dashed border-[var(--tempo-border)]"}`}>
                                        <button
                                            type="button"
                                            disabled={removingTokenId !== null}
                                            onClick={() => void handleRemoveToken(token.id, token.symbol)}
                                            className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:text-red-600 cursor-pointer rounded-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {removingTokenId === token.id ? (
                                                <span className="inline-flex items-center gap-1">
                                                    <Loader2 className="h-3 w-3 animate-spin" />
                                                    Removing...
                                                </span>
                                            ) : (
                                                "Remove"
                                            )}
                                        </button>
                                    </TableCell>
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
                <div className="px-4">
                    <PaginationSimple
                        currentPage={currentPage}
                        hasNext={hasNext}
                        hasPrev={currentPage > 1}
                        onPageChange={setCurrentPage}
                        isLoading={isLoading}
                        rightContent={
                            <>
                                <span className="text-foreground/90">{tokens.length.toLocaleString()}</span>
                                <span className="tempo-muted ml-1">tokens on this page</span>
                            </>
                        }
                    />
                </div>
            </div>
            <AddAllowlistTokenModal
                open={isAddTokenModalOpen}
                onOpenChange={setIsAddTokenModalOpen}
                onAddToken={handleAddToken}
            />
        </Layout>
    )
}
