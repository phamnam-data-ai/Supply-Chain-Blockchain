'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { getActiveAccount, getContract, getReadOnlyContract, getSilentAccount } from '@/lib/web3'
import { getWalletRoleFlags } from '@/lib/contractUtils'
import { parseTransactionError } from '@/lib/errorUtils'
import { showNotification } from '@/components/Notification'
import { DashboardPageShell } from '@/components/dashboard/page-shell'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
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
  formatChainDate,
  formatChainTimestamp,
  getStageBadgeClass,
  normalizeProduct,
  normalizeProductMeta,
  normalizeTimeline,
  shortenHash,
} from '@/lib/supplyChain'

export default function OrderMaterials() {
  const router = useRouter()
  const [currentAccount, setCurrentAccount] = useState('')
  const [loader, setLoader] = useState(true)
  const [products, setProducts] = useState<{ [key: number]: ProductRow }>({})
  const [metadataById, setMetadataById] = useState<{ [key: number]: ProductMetaRow }>({})
  const [createdTimes, setCreatedTimes] = useState<{ [key: number]: string | null }>({})
  const [productName, setProductName] = useState('')
  const [batchCode, setBatchCode] = useState('')
  const [expiryDateInput, setExpiryDateInput] = useState('')
  const [productDescription, setProductDescription] = useState('')
  const [productStages, setProductStages] = useState<{ [key: number]: string }>({})
  const [isProducer, setIsProducer] = useState(false)
  const [roleCounts, setRoleCounts] = useState({
    supplier: 0,
    producer: 0,
    distributor: 0,
    seller: 0,
  })
  const [isSubmitting, setIsSubmitting] = useState(false)

  const loadBlockchainData = useCallback(async () => {
    try {
      setLoader(true)
      const [{ contract }, silentAcc] = await Promise.all([getReadOnlyContract(), getSilentAccount()])
      setCurrentAccount(silentAcc ?? '')

      const productCount = Number(await contract.methods.productCtr().call())
      const productsById: { [key: number]: ProductRow } = {}
      const stagesByProductId: { [key: number]: string } = {}
      const timesByProductId: { [key: number]: string | null } = {}
      const metaMap: { [key: number]: ProductMetaRow } = {}

      const hasTimelines = typeof contract.methods.ProductTimelines === 'function'
      const hasMetadata = typeof contract.methods.ProductMetadata === 'function'

      for (let i = 0; i < productCount; i++) {
        const id = i + 1
        const raw = (await contract.methods.ProductStock(id).call()) as Record<string, unknown>
        productsById[id] = normalizeProduct(raw)
        stagesByProductId[id] = String(await contract.methods.showStage(id).call())
        if (hasTimelines) {
          try {
            const tlRaw = (await contract.methods.ProductTimelines(id).call()) as Record<string, unknown>
            timesByProductId[id] = formatChainTimestamp(normalizeTimeline(tlRaw).createdAt)
          } catch {
            timesByProductId[id] = null
          }
        }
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
      setCreatedTimes(timesByProductId)
      setMetadataById(metaMap)

      const [supplierCount, producerCount, distributorCount, sellerCount, roleFlags] = await Promise.all([
        contract.methods.supplierCtr().call(),
        contract.methods.producerCtr().call(),
        contract.methods.distributorCtr().call(),
        contract.methods.sellerCtr().call(),
        silentAcc ? getWalletRoleFlags(silentAcc) : Promise.resolve(null),
      ])

      setRoleCounts({
        supplier: Number(supplierCount),
        producer: Number(producerCount),
        distributor: Number(distributorCount),
        seller: Number(sellerCount),
      })
      setIsProducer(Boolean(roleFlags?.isProducer))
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

  const handleCreateProduct = async (event: React.FormEvent) => {
    event.preventDefault()
    const trimmedName = productName.trim()
    const trimmedDesc = productDescription.trim()
    const trimmedBatch = batchCode.trim()
    if (!trimmedName || !trimmedDesc) {
      showNotification('Product name and description are required.', 'error')
      return
    }

    let expiryUnix = 0
    if (expiryDateInput) {
      const parsedMs = Date.parse(`${expiryDateInput}T23:59:59`)
      if (Number.isNaN(parsedMs) || parsedMs <= Date.now()) {
        showNotification('Expiry date must be a valid future date.', 'error')
        return
      }
      expiryUnix = Math.floor(parsedMs / 1000)
    }

    setIsSubmitting(true)
    try {
      const { contract: writeContract } = await getContract()
      const account = await getActiveAccount()
      setCurrentAccount(account)

      let receipt
      if (typeof writeContract.methods.addProductWithDetails === 'function') {
        receipt = await writeContract.methods
          .addProductWithDetails(trimmedName, trimmedDesc, trimmedBatch, expiryUnix)
          .send({ from: account })
      } else {
        receipt = await writeContract.methods.addProduct(trimmedName, trimmedDesc).send({ from: account })
      }

      if (receipt) {
        void loadBlockchainData()
        setProductName('')
        setBatchCode('')
        setExpiryDateInput('')
        setProductDescription('')
        showNotification('Product batch registered on-chain with cryptographic certificate.', 'success')
      }
    } catch (err: unknown) {
      console.error('Transaction error:', err)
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

  const rolesReady =
    roleCounts.supplier > 0 &&
    roleCounts.producer > 0 &&
    roleCounts.distributor > 0 &&
    roleCounts.seller > 0

  return (
    <DashboardPageShell heading="Order Materials" subheading="Create on-chain products">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 rounded-2xl border bg-card p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-linear-to-br from-green-500 to-emerald-500 shadow-lg">
                <svg aria-hidden="true" className="h-8 w-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                </svg>
              </div>
              <div>
                <h1 className="text-3xl font-bold text-foreground">Order Materials</h1>
                <p className="text-sm text-muted-foreground">
                  Register new product batches with lot codes, expiry protection, and keccak256 certificates
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              className="border-destructive/50 text-destructive hover:bg-destructive/10"
              onClick={() => router.push('/')}
            >
              Home
            </Button>
          </div>
          <div className="rounded-lg bg-muted p-2 font-mono text-xs text-muted-foreground">
            <span className="font-semibold">Account:</span> {currentAccount}
          </div>
        </div>

        {!isProducer && (
          <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-5 shadow-sm dark:bg-red-500/15">
            <div className="flex items-start">
              <div className="shrink-0">
                <svg aria-hidden="true" className="h-6 w-6 text-destructive" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div className="ml-3 flex-1">
                <h2 className="mb-2 font-bold text-foreground">Access restricted</h2>
                <p className="mb-2 text-sm text-muted-foreground">
                  Only a registered <span className="font-semibold text-foreground">producer</span> can create product
                  batches on-chain. Connect the wallet registered as a producer, or register this address on{' '}
                  <span className="font-semibold text-foreground">Register Roles</span>.
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">Your account:</span>{' '}
                  <span className="font-mono">{currentAccount}</span>
                </p>
              </div>
            </div>
          </div>
        )}

        {isProducer && !rolesReady && (
          <div className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 shadow-sm dark:bg-amber-500/15">
            <h2 className="mb-2 font-bold text-foreground">Requirements not met</h2>
            <p className="text-sm text-muted-foreground">
              Register at least one supplier, producer, distributor, and seller before creating a batch.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              {(
                [
                  ['Supplier', roleCounts.supplier],
                  ['Producer', roleCounts.producer],
                  ['Distributor', roleCounts.distributor],
                  ['Seller', roleCounts.seller],
                ] as const
              ).map(([label, count]) => (
                <div
                  key={label}
                  className={`rounded-lg border p-3 ${count > 0 ? 'border-emerald-500/30 bg-emerald-500/10 dark:bg-emerald-500/15' : 'border-destructive/30 bg-destructive/10 dark:bg-destructive/15'}`}
                >
                  <div className="mb-1 text-xs font-semibold text-foreground">{label}</div>
                  <div className={`text-lg font-bold ${count > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-destructive'}`}>
                    {count} registered
                  </div>
                </div>
              ))}
            </div>
            <Button type="button" variant="outline" className="mt-4" onClick={() => router.push('/register-roles')}>
              Go to Register Roles
            </Button>
          </div>
        )}

        <Card className="mb-6 shadow-sm">
          <CardHeader>
            <CardTitle>Create Product Batch</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateProduct} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="md:col-span-1">
                  <label htmlFor="product-name" className="mb-1.5 block text-sm font-semibold text-foreground">
                    Product Name *
                  </label>
                  <Input
                    id="product-name"
                    name="productName"
                    type="text"
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="e.g., Cà phê rang xay Arabica 500g"
                    value={productName}
                    required
                    disabled={isSubmitting}
                  />
                </div>
                <div>
                  <label htmlFor="batch-code" className="mb-1.5 block text-sm font-semibold text-foreground">
                    Batch / Lot Code
                  </label>
                  <Input
                    id="batch-code"
                    name="batchCode"
                    type="text"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(e) => setBatchCode(e.target.value)}
                    placeholder="e.g., LOT-CF-2026-01 (auto if empty)"
                    value={batchCode}
                    disabled={isSubmitting}
                    className="font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="expiry-date" className="mb-1.5 block text-sm font-semibold text-foreground">
                    Expiry Date (Optional)
                  </label>
                  <Input
                    id="expiry-date"
                    name="expiryDate"
                    type="date"
                    aria-describedby="expiry-hint"
                    onChange={(e) => setExpiryDateInput(e.target.value)}
                    value={expiryDateInput}
                    disabled={isSubmitting}
                  />
                  <p id="expiry-hint" className="mt-1 text-xs text-muted-foreground">
                    Smart contract blocks stage transitions automatically once expired.
                  </p>
                </div>
              </div>

              <div>
                <label htmlFor="product-description" className="mb-1.5 block text-sm font-semibold text-foreground">
                  Origin & Quality Specification *
                </label>
                <Textarea
                  id="product-description"
                  name="productDescription"
                  onChange={(e) => setProductDescription(e.target.value)}
                  placeholder="e.g., Cầu Đất, Đà Lạt — Rang mộc Medium, đóng gói túi van 1 chiều 500g"
                  value={productDescription}
                  required
                  disabled={isSubmitting}
                  rows={3}
                />
              </div>

              <Button type="submit" className="w-full" disabled={!isProducer || !rolesReady || isSubmitting}>
                {isSubmitting ? 'Signing & Recording on Blockchain…' : 'Register Batch On-Chain'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>On-Chain Product Batches</CardTitle>
            <Badge variant="secondary">Total: {Object.keys(products).length}</Badge>
          </CardHeader>
          <CardContent>
            {Object.keys(products).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No batches yet. Register one above, then advance stages on Supply Materials.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ID</TableHead>
                    <TableHead>Batch Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Cert Hash (keccak256)</TableHead>
                    <TableHead>Created / Expiry</TableHead>
                    <TableHead>Current stage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {Object.keys(products).map((key) => {
                    const id = Number.parseInt(key, 10)
                    const stage = productStages[id]
                    const meta = metadataById[id]
                    const expStr = formatChainDate(meta?.expiryDate)
                    return (
                      <TableRow key={key}>
                        <TableCell className="font-semibold">#{products[id].id}</TableCell>
                        <TableCell className="font-mono text-xs">{meta?.batchCode || `BATCH-${id}`}</TableCell>
                        <TableCell>
                          <div className="font-medium">{products[id].name}</div>
                          <div className="max-w-xs truncate text-xs text-muted-foreground">
                            {products[id].description}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {meta?.dataHash ? shortenHash(meta.dataHash) : '—'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          <div>{createdTimes[id] ?? '—'}</div>
                          {expStr && <div className="text-[11px]">EXP: {expStr}</div>}
                        </TableCell>
                        <TableCell>
                          <Badge className={getStageBadgeClass(stage)}>{stage}</Badge>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardPageShell>
  )
}
