"use client"

import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export default function PayeesPage() {
    return (
        <Layout>
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-xl font-semibold text-foreground">Payees</h1>
                <Button disabled>Add Payee</Button>
            </div>

            <div className="border border-border rounded-md min-w-[1200px]">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead className="w-[200px]">Label</TableHead>
                            <TableHead className="w-[300px]">Address</TableHead>
                            <TableHead className="w-[100px]">Status</TableHead>
                            <TableHead className="w-[160px]">Created At</TableHead>
                            <TableHead className="w-[120px] text-right">Actions</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        <TableRow>
                            <TableCell colSpan={5} className="text-center text-muted-foreground py-12">
                                <div className="space-y-4">
                                    <p>No payees found</p>
                                    <Button disabled variant="outline">Add your first payee</Button>
                                </div>
                            </TableCell>
                        </TableRow>
                    </TableBody>
                </Table>
            </div>
        </Layout>
    )
}
