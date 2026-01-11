"use client"

import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Separator } from "@/components/ui/separator"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export default function RunDetailPage({ params }: { params: { runId: string } }) {
    return (
        <Layout>
            <div className="space-y-8">
                <div className="flex justify-between items-start">
                    <div>
                        <h1 className="text-xl font-semibold text-foreground">Run – {params.runId}</h1>
                        <div className="mt-2 flex items-center space-x-6">
                            <div className="flex items-center space-x-2">
                                <span className="text-sm font-medium text-muted-foreground">Status:</span>
                                <span className="text-sm text-foreground">-</span>
                            </div>
                            <div className="flex items-center space-x-2">
                                <span className="text-sm font-medium text-muted-foreground">Period:</span>
                                <span className="text-sm text-foreground">-</span>
                            </div>
                        </div>
                    </div>
                    <div className="flex space-x-3">
                        <Button disabled>Execute</Button>
                        <Button disabled variant="outline">Cancel</Button>
                        <Button disabled variant="outline">Export</Button>
                    </div>
                </div>

                <div className="grid grid-cols-4 gap-4">
                    <Card>
                        <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium text-muted-foreground">Status</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-semibold">-</div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium text-muted-foreground">Items Count</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-semibold">-</div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium text-muted-foreground">Total Amount</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-semibold">-</div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium text-muted-foreground">Last Updated</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="text-lg font-semibold">-</div>
                        </CardContent>
                    </Card>
                </div>

                <Separator />

                <div>
                    <h2 className="text-lg font-medium text-foreground mb-4">Items</h2>
                    <div className="border border-border rounded-md min-w-[1200px]">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-[200px]">Payee</TableHead>
                                    <TableHead className="w-[300px]">Address</TableHead>
                                    <TableHead className="w-[140px]">Amount</TableHead>
                                    <TableHead className="w-[100px]">Status</TableHead>
                                    <TableHead className="w-[120px] text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                <TableRow>
                                    <TableCell colSpan={5} className="text-center text-muted-foreground py-12">
                                        <div className="space-y-4">
                                            <p>No items found</p>
                                            <Button disabled variant="outline">Add items to this run</Button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            </TableBody>
                        </Table>
                    </div>
                </div>

                <Separator />

                <div>
                    <h2 className="text-lg font-medium text-foreground mb-4">Timeline / Audit</h2>
                    <Card>
                        <CardContent className="pt-6">
                            <div className="text-center text-muted-foreground py-8">
                                No timeline events
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </Layout>
    )
}
