"use client"

import { Layout } from "@/components/layout/layout"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export default function JoinRequestsPage() {
    return (
        <Layout>
            <div className="space-y-8">
                <div>
                    <h1 className="text-xl font-semibold text-foreground mb-6">Join Requests</h1>
                    <div className="border border-border rounded-md min-w-[1200px]">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-[200px]">Requester</TableHead>
                                    <TableHead className="w-[200px]">Organization</TableHead>
                                    <TableHead className="w-[100px]">Status</TableHead>
                                    <TableHead className="w-[160px]">Requested At</TableHead>
                                    <TableHead className="w-[140px] text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                <TableRow>
                                    <TableCell colSpan={5} className="text-center text-muted-foreground py-12">
                                        <div className="space-y-4">
                                            <p>No join requests found</p>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            </TableBody>
                        </Table>
                    </div>
                </div>
            </div>
        </Layout>
    )
}
