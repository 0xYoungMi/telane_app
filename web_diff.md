diff --git a/src/app/runs/[runId]/page.tsx b/src/app/runs/[runId]/page.tsx
index 6675370..d811eb7 100644
--- a/src/app/runs/[runId]/page.tsx
+++ b/src/app/runs/[runId]/page.tsx
@@ -86,7 +86,6 @@ export default function RunDetailPage() {
         setStagingItems(prev => [...prev, {
             payeeAddress: "",
             amount: "",
-            memo: ""
         }])
     }
 
@@ -240,13 +239,6 @@ export default function RunDetailPage() {
                         </div>
                     )}
 
-                    {run.memo && (
-                        <div>
-                            <div className="text-sm font-medium text-muted-foreground">Memo</div>
-                            <div className="text-sm">{run.memo}</div>
-                        </div>
-                    )}
-
                     <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                         <div>
                             <div className="text-sm font-medium text-muted-foreground">Token</div>
@@ -379,12 +371,7 @@ export default function RunDetailPage() {
                                             </div>
                                         </TableCell>
                                         <TableCell className="flex-1 min-w-[200px]">
-                                            <Input
-                                                value={item.memo || ""}
-                                                onChange={(e) => handleStagingItemChange(index, "memo", e.target.value)}
-                                                placeholder="Memo (optional)"
-                                                className="w-full min-w-0"
-                                            />
+                                            <div className="text-sm text-muted-foreground">—</div>
                                         </TableCell>
                                         <TableCell className="w-[120px]">
                                             <div className="flex items-center justify-between">
diff --git a/src/components/items/import-modal.tsx b/src/components/items/import-modal.tsx
index ee025e3..c4ecae4 100644
--- a/src/components/items/import-modal.tsx
+++ b/src/components/items/import-modal.tsx
@@ -68,7 +68,7 @@ export function ImportModal({ runId, orgId, isOpen, onClose, onSuccess }: Import
                 <DialogHeader>
                     <DialogTitle>Import Items from CSV</DialogTitle>
                     <DialogDescription>
-                        Upload a CSV file to import payroll items. The file should contain columns for payeeAddress, amount, and optional memo and purpose.
+                        Upload a CSV file to import payroll items. The file should contain columns for payeeAddress, amount, and optional purpose.
                     </DialogDescription>
                 </DialogHeader>
                 <div className="space-y-4 py-4">
diff --git a/src/lib/api/runs.ts b/src/lib/api/runs.ts
index 3388656..14c67cb 100644
--- a/src/lib/api/runs.ts
+++ b/src/lib/api/runs.ts
@@ -4,8 +4,6 @@ export interface CreateItemPayload {
     payeeAddress: string
     amount: string
     purpose?: string
-    memo?: string
-    metadata?: Record<string, string | number | boolean | null>
 }
 
 export interface Run {
@@ -13,7 +11,6 @@ export interface Run {
     orgId: string
     period: string
     purpose?: string
-    memo?: string
     metadata: Record<string, unknown>
     token: 'USDC' | 'USDT' | 'OTHER'
     tokenAddress: string
@@ -47,7 +44,6 @@ export interface CreateRunPayload {
     orgId: string
     period: string
     purpose?: string
-    memo?: string
     token: 'USDC' | 'USDT' | 'OTHER'
     tokenAddress?: string
 }
