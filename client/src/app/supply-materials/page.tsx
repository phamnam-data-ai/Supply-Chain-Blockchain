'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle } from 'lucide-react'
import { getActiveAccount, getContract, getReadOnlyContract, getSilentAccount } from '@/lib/web3'
import { type ActorRoleFlags, getWalletRoleFlags } from '@/lib/contractUtils'
import { parseTransactionError } from '@/lib/errorUtils'
import { showNotification } from '@/components/Notification'
import { DashboardPageShell } from '@/components/dashboard/page-shell'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  type ProductMetaRow,
  type ProductRow,
  emptyProductMeta,
  getStageBadgeClass,
  normalizeProduct,
  normalizeProductMeta,
  parseChainProductId,
} from '@/lib/supplyChain'

/** Determines which step (1..5, or 0 if terminal/locked) comes next for a ProductRow. */
function getNextStepForProduct(p: ProductRow | undefined, stageLabel?: string): number {
  if (!p) return 0
  if (stageLabel === 'Recalled' || stageLabel === 'Expired') return 0
  const stageNum = Number(p.stage)
  if (stageNum === 0) return 1
  if (stageNum === 1) return 2
  if (stageNum === 2) return 3
  if (stageNum === 3) {
    return Number(p.sellerId) === 0 ? 4 : 5
  }
  return 0
}

export default function SupplyMaterials() {
  const router = useRouter()
  const [currentAccount, setCurrentAccount] = useState('')
  const [walletRoles, setWalletRoles] = useState<ActorRoleFlags | null>(null)
  const [loader, setLoader] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [products, setProducts] = useState<{ [key: number]: ProductRow }>({})
  const [metadataById, setMetadataById] = useState<{ [key: number]: ProductMetaRow }>({})
  const [productStages, setProductStages] = useState<{ [key: number]: string }>({})
  const [productId, setProductId] = useState('')
  const [recallReason, setRecallReason] = useState('')

  const loadBlockchainData = useCallback(async () => {
    try {
      setLoader(true)
      const [{ contract }, silentAcc] = await Promise.all([getReadOnlyContract(), getSilentAccount()])
      setCurrentAccount(silentAcc ?? '')

      const [productCountRaw, flags] = await Promise.all([
        contract.methods.productCtr().call(),
        silentAcc ? getWalletRoleFlags(silentAcc) : Promise.resolve(null),
      ])
      setWalletRoles(flags)

      const productCount = Number(productCountRaw)
      const productsById: { [key: number]: ProductRow } = {}
      const stagesByProductId: { [key: number]: string } = {}
      const metaMap: { [key: number]: ProductMetaRow } = {}
      const hasMetadata = typeof contract.methods.ProductMetadata === 'function'

      for (let i = 0; i < productCount; i++) {
        const id = i + 1
        const raw = (await contract.methods.ProductStock(id).call()) as Record<string, unknown>
        productsById[id] = normalizeProduct(raw)
        stagesByProductId[id] = String(await contract.methods.showStage(id).call())
        if (hasMetadata) {
          try {
            const mRaw = (await contract.methods.ProductMetadata(id).call()) as Record<string, unknown>
            metaMap[id] = normalizeProductMeta(mRaw)
          } catch {
            metaMap[id] = emptyProductMeta
          }
        } else {
          metaMap[id] = emptyProductMeta
        }
      }

      setProducts(productsById)
      setProductStages(stagesByProductId)
      setMetadataById(metaMap)
    } catch (err: unknown) {
      console.error('Error loading blockchain data:', err)
      const parsedError = parseTransactionError(err)
      showNotification(parsedError.message, 'error')
    } finally {
      setLoader(false)
    }
  }, [])

  useEffect(() => {
    queueMicrotask(() => {
      void loadBlockchainData()
    })
  }, [loadBlockchainData])

  const selectedChainId = parseChainProductId(productId)
  const selectedProduct = selectedChainId ? products[selectedChainId] : undefined
  const selectedStageLabel = selectedChainId ? productStages[selectedChainId] : undefined
  const selectedMeta = selectedChainId ? metadataById[selectedChainId] : undefined
  const recommendedStep = getNextStepForProduct(selectedProduct, selectedStageLabel)

  const activeRoleLabels = useMemo(() => {
    if (!walletRoles) return []
    const list: string[] = []
    if (walletRoles.isOwner) list.push('Owner')
    if (walletRoles.isSupplier) list.push('Supplier')
    if (walletRoles.isProducer) list.push('Producer')
    if (walletRoles.isDistributor) list.push('Distributor')
    if (walletRoles.isSeller) list.push('Seller')
    return list
  }, [walletRoles])

  const runStageTx = async (
    event: React.FormEvent,
    methodName: 'supplyProduct' | 'processProduct' | 'distributeProduct' | 'listForSale' | 'markProductSold',
    successMessage: string,
  ) => {
    event.preventDefault()
    const chainId = parseChainProductId(productId)
    if (chainId === null) {
      showNotification('Enter or select a positive whole-number product ID.', 'error')
      return
    }
    setIsSubmitting(true)
    try {
      const { contract: writeContract } = await getContract()
      const account = await getActiveAccount()
      setCurrentAccount(account)
      const receipt = await writeContract.methods[methodName](chainId).send({ from: account })
      if (receipt) {
        void loadBlockchainData()
        showNotification(successMessage, 'success')
      }
    } catch (err: unknown) {
      console.error('Transaction error:', err)
      const parsedError = parseTransactionError(err)
      showNotification(parsedError.message, 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRecallProduct = async (event: React.FormEvent) => {
    event.preventDefault()
    const chainId = parseChainProductId(productId)
    if (chainId === null) {
      showNotification('Select a valid product ID above before issuing a recall.', 'error')
      return
    }
    const trimmedReason = recallReason.trim()
    if (!trimmedReason) {
      showNotification('Enter a reason for recalling this batch.', 'error')
      return
    }
    setIsSubmitting(true)
    try {
      const { contract: writeContract } = await getContract()
      if (typeof writeContract.methods.recallProduct !== 'function') {
        showNotification('Redeploy the updated SupplyChain contract to use on-chain recall.', 'error')
        return
      }
      const account = await getActiveAccount()
      setCurrentAccount(account)
      const receipt = await writeContract.methods.recallProduct(chainId, trimmedReason).send({ from: account })
      if (receipt) {
        setRecallReason('')
        void loadBlockchainData()
        showNotification('Emergency batch recall recorded permanently on-chain.', 'warning')
      }
    } catch (err: unknown) {
      console.error('Recall error:', err)
      const parsedError = parseTransactionError(err)
      showNotification(parsedError.message, 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (loader) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center">
          <div className="mx-auto mb-4 h-16 w-16 animate-spin rounded-full border-b-4 border-primary" />
          <p className="text-2xl font-bold text-foreground">Loading...</p>
        </div>
      </div>
    )
  }

  const stepDescriptions: Record<number, string> = {
    1: 'Step 1 — Supplier handoff (Supplier wallet)',
    2: 'Step 2 — Producer processing (Producer wallet)',
    3: 'Step 3 — Distribution (Distributor wallet)',
    4: 'Step 4 — List for sale (Seller wallet)',
    5: 'Step 5 — Mark as sold (Same Seller wallet)',
  }

  const canRecall = Boolean(walletRoles?.isOwner || walletRoles?.isProducer)

  return (
    <DashboardPageShell heading="Supply Materials" subheading="Advance products on chain">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 rounded-2xl border bg-card p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-linear-to-br from-orange-500 to-red-500 shadow-lg">
                <svg aria-hidden="true" className="h-8 w-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <div>
                <h1 className="text-3xl font-bold text-foreground">Supply chain flow</h1>
                <p className="text-sm text-muted-foreground">Click a product row below to select it, then run its next stage</p>
              </div>
            </div>
            <Button type="button" variant="destructive" onClick={() => router.push('/')} className="flex items-center">
              Home
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono">Account: {currentAccount}</span>
            <span className="hidden sm:inline">·</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-foreground">Your roles:</span>
              {activeRoleLabels.length > 0 ? (
                activeRoleLabels.map((r) => (
                  <Badge key={r} variant="secondary" className="text-[11px]">
                    {r}
                  </Badge>
                ))
              ) : (
                <span>None registered</span>
              )}
            </div>
          </div>
        </div>

        <Card className="mb-6 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center text-2xl font-bold text-foreground">
              Products
            </CardTitle>
            <Badge variant="secondary">Total: {Object.keys(products).length}</Badge>
          </CardHeader>
          <CardContent>
            {Object.keys(products).length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-lg text-muted-foreground">No products yet</p>
                <p className="mt-2 text-sm text-muted-foreground">Create one from Order Materials</p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ID</TableHead>
                    <TableHead>Batch Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Current stage</TableHead>
                    <TableHead>Select</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {Object.keys(products).map((key) => {
                    const chainProductId = Number.parseInt(key, 10)
                    const stage = productStages[chainProductId]
                    const isSelected = selectedChainId === chainProductId
                    const batch = metadataById[chainProductId]?.batchCode || `BATCH-${chainProductId}`
                    return (
                      <TableRow
                        key={key}
                        onClick={() => setProductId(String(chainProductId))}
                        className={`cursor-pointer transition-colors hover:bg-muted/50 ${isSelected ? 'bg-primary/5' : ''}`}
                      >
                        <TableCell className="font-semibold">#{products[chainProductId].id}</TableCell>
                        <TableCell className="font-mono text-xs">{batch}</TableCell>
                        <TableCell>
                          <div className="font-medium">{products[chainProductId].name}</div>
                          <div className="max-w-xs truncate text-xs text-muted-foreground">
                            {products[chainProductId].description}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge className={getStageBadgeClass(stage)}>{stage}</Badge>
                        </TableCell>
                        <TableCell>
                          <Button
                            type="button"
                            size="sm"
                            variant={isSelected ? 'default' : 'outline'}
                            onClick={(e) => {
                              e.stopPropagation()
                              setProductId(String(chainProductId))
                            }}
                          >
                            {isSelected ? 'Selected' : 'Select'}
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="mb-6 shadow-sm">
          <CardHeader>
            <CardTitle>Selected Product ID</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <label htmlFor="supply-product-id" className="block text-sm text-muted-foreground">
              Click a product above or enter the on-chain product ID (whole number):
            </label>
            <Input
              id="supply-product-id"
              name="productId"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              placeholder="e.g. 1"
              className="max-w-md"
            />
            {selectedProduct && (
              <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                <span className="font-semibold text-foreground">
                  #{selectedProduct.id} ({selectedMeta?.batchCode || `BATCH-${selectedProduct.id}`}) —{' '}
                  {selectedProduct.name}
                </span>{' '}
                <span className="text-muted-foreground">({selectedStageLabel})</span>
                {selectedMeta?.isRecalled ? (
                  <p className="mt-1 text-xs font-semibold text-destructive">
                    ⚠ Recalled on-chain ({selectedMeta.recallReason}). Smart Contract permanently blocks further transitions.
                  </p>
                ) : selectedStageLabel === 'Expired' ? (
                  <p className="mt-1 text-xs font-semibold text-destructive">
                    ⏰ Batch expired. Smart Contract blocks downstream distribution and retail sale.
                  </p>
                ) : (
                  <p className="mt-1 text-xs font-medium text-primary">
                    {recommendedStep > 0
                      ? `Recommended next action: ${stepDescriptions[recommendedStep]}`
                      : '✓ This product has completed all stages (Sold).'}
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          {/* Step 1 */}
          <div
            className={`rounded-2xl border p-6 shadow-sm transition-all ${
              recommendedStep === 1
                ? 'border-blue-500 bg-blue-500/15 ring-2 ring-blue-500/40'
                : 'border-blue-500/30 bg-blue-500/10 dark:bg-blue-500/15'
            }`}
          >
            <div className="mb-4 flex items-center">
              <div className="mr-4 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-500 font-bold text-white shadow-lg">
                1
              </div>
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-foreground">Step 1: Supplier handoff</h2>
                  {recommendedStep === 1 && <Badge>Next Step</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">Registered supplier · Created → Processing</p>
              </div>
            </div>
            <form
              onSubmit={(e) => runStageTx(e, 'supplyProduct', 'Supplier step recorded.')}
              className="flex gap-3"
            >
              <Button type="submit" disabled={isSubmitting} className="px-8 py-3">
                Record supplier
              </Button>
            </form>
          </div>

          {/* Step 2 */}
          <div
            className={`rounded-2xl border p-6 shadow-sm transition-all ${
              recommendedStep === 2
                ? 'border-green-500 bg-green-500/15 ring-2 ring-green-500/40'
                : 'border-green-500/30 bg-green-500/10 dark:bg-green-500/15'
            }`}
          >
            <div className="mb-4 flex items-center">
              <div className="mr-4 flex h-12 w-12 items-center justify-center rounded-xl bg-green-500 font-bold text-white shadow-lg">
                2
              </div>
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-foreground">Step 2: Producer processing</h2>
                  {recommendedStep === 2 && <Badge>Next Step</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">Registered producer · Processing → In transit</p>
              </div>
            </div>
            <form
              onSubmit={(e) => runStageTx(e, 'processProduct', 'Producer step recorded.')}
              className="flex gap-3"
            >
              <Button type="submit" disabled={isSubmitting} className="px-8 py-3">
                Record producer
              </Button>
            </form>
          </div>

          {/* Step 3 */}
          <div
            className={`rounded-2xl border p-6 shadow-sm transition-all ${
              recommendedStep === 3
                ? 'border-purple-500 bg-purple-500/15 ring-2 ring-purple-500/40'
                : 'border-purple-500/30 bg-purple-500/10 dark:bg-purple-500/15'
            }`}
          >
            <div className="mb-4 flex items-center">
              <div className="mr-4 flex h-12 w-12 items-center justify-center rounded-xl bg-purple-500 font-bold text-white shadow-lg">
                3
              </div>
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-foreground">Step 3: Distribution</h2>
                  {recommendedStep === 3 && <Badge>Next Step</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">Registered distributor · In transit → For sale (Unlisted)</p>
              </div>
            </div>
            <form
              onSubmit={(e) => runStageTx(e, 'distributeProduct', 'Distributor step recorded.')}
              className="flex gap-3"
            >
              <Button type="submit" disabled={isSubmitting} className="px-8 py-3">
                Record distributor
              </Button>
            </form>
          </div>

          {/* Step 4 */}
          <div
            className={`rounded-2xl border p-6 shadow-sm transition-all ${
              recommendedStep === 4
                ? 'border-orange-500 bg-orange-500/15 ring-2 ring-orange-500/40'
                : 'border-orange-500/30 bg-orange-500/10 dark:bg-orange-500/15'
            }`}
          >
            <div className="mb-4 flex items-center">
              <div className="mr-4 flex h-12 w-12 items-center justify-center rounded-xl bg-orange-500 font-bold text-white shadow-lg">
                4
              </div>
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-foreground">Step 4: List for sale</h2>
                  {recommendedStep === 4 && <Badge>Next Step</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Registered seller · claims listing on-chain (cannot be overwritten once listed)
                </p>
              </div>
            </div>
            <form
              onSubmit={(e) => runStageTx(e, 'listForSale', 'Seller listing recorded.')}
              className="flex gap-3"
            >
              <Button type="submit" disabled={isSubmitting} className="px-8 py-3">
                List for sale
              </Button>
            </form>
          </div>

          {/* Step 5 */}
          <div
            className={`rounded-2xl border p-6 shadow-sm transition-all ${
              recommendedStep === 5
                ? 'border-red-500 bg-red-500/15 ring-2 ring-red-500/40'
                : 'border-red-500/30 bg-red-500/10 dark:bg-red-500/15'
            }`}
          >
            <div className="mb-4 flex items-center">
              <div className="mr-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-500 font-bold text-white shadow-lg">
                5
              </div>
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-foreground">Step 5: Mark sold</h2>
                  {recommendedStep === 5 && <Badge>Next Step</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">Same seller who listed · For sale → Sold</p>
              </div>
            </div>
            <form
              onSubmit={(e) => runStageTx(e, 'markProductSold', 'Product marked as sold.')}
              className="flex gap-3"
            >
              <Button type="submit" disabled={isSubmitting} className="px-8 py-3">
                Mark as sold
              </Button>
            </form>
          </div>

          {/* Quality Control: Emergency On-Chain Recall */}
          <Card className="border-destructive/35 bg-destructive/5 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg text-destructive">
                <AlertTriangle aria-hidden="true" className="h-5 w-5" />
                Quality Control — Emergency On-Chain Recall
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="mb-4 text-sm text-muted-foreground">
                Contract Owner or the originating Producer can permanently flag a defective or contaminated batch on the
                blockchain. Once recalled, Smart Contract modifiers immediately block any further supply or retail sales
                and warn consumers scanning the QR code.
              </p>
              <form onSubmit={handleRecallProduct} className="flex flex-col gap-3 sm:flex-row">
                <div className="flex-1">
                  <label htmlFor="recall-reason" className="sr-only">
                    Recall Reason
                  </label>
                  <Input
                    id="recall-reason"
                    name="recallReason"
                    type="text"
                    value={recallReason}
                    onChange={(e) => setRecallReason(e.target.value)}
                    placeholder="Reason for recall (e.g., Cold-chain breach or packaging defect)"
                    disabled={!canRecall || isSubmitting || Boolean(selectedMeta?.isRecalled)}
                  />
                </div>
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={!canRecall || isSubmitting || Boolean(selectedMeta?.isRecalled)}
                >
                  {selectedMeta?.isRecalled ? 'Batch Already Recalled' : 'Recall Selected Batch'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardPageShell>
  )
}
