"use client"

import { Layout } from "@/components/layout/layout"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export default function SettingsPage() {
    return (
        <Layout>
            <div className="space-y-8">
                <h1 className="text-xl font-semibold text-foreground">Settings</h1>

                <Card>
                    <CardHeader>
                        <CardTitle>Organization Info</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="text-sm font-medium text-muted-foreground">Organization Name</label>
                                    <div className="mt-1 text-sm text-foreground">-</div>
                                </div>
                                <div>
                                    <label className="text-sm font-medium text-muted-foreground">Organization ID</label>
                                    <div className="mt-1 text-sm text-foreground">-</div>
                                </div>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Separator />

                <Card>
                    <CardHeader>
                        <CardTitle>Members</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="border border-border rounded-md min-w-[1200px]">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[200px]">Name</TableHead>
                                        <TableHead className="w-[200px]">Email</TableHead>
                                        <TableHead className="w-[100px]">Role</TableHead>
                                        <TableHead className="w-[160px]">Joined At</TableHead>
                                        <TableHead className="w-[120px] text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    <TableRow>
                                        <TableCell colSpan={5} className="text-center text-muted-foreground py-12">
                                            <div className="space-y-4">
                                                <p>No members found</p>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>

                <Separator />

                <Card>
                    <CardHeader>
                        <CardTitle>Danger Zone</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-4">
                            <p className="text-sm text-muted-foreground">
                                Irreversible and destructive actions. Please proceed with caution.
                            </p>
                            <div className="space-y-2">
                                <div className="flex justify-between items-center p-4 border border-border rounded-md">
                                    <div>
                                        <h4 className="font-medium text-foreground">Delete Organization</h4>
                                        <p className="text-sm text-muted-foreground">Permanently delete this organization and all associated data.</p>
                                    </div>
                                    <div className="text-sm text-destructive font-medium">Danger</div>
                                </div>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </Layout>
    )
}
