'use client'

import { useState, useEffect, useCallback, useMemo, useRef, type ReactElement } from 'react'
import { useRouter } from 'next/navigation'
import { Download } from 'lucide-react'
import { getActiveAccount, getContract } from '@/lib/web3'
import { QRCodeCanvas } from 'qrcode.react'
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
  type ProductRow,
  type ProductTimelineRow,
  emptyProductTimeline,
  formatChainTimestamp,
  getStageBadgeClass,
  normalizeProduct,
  normalizeTimeline,
  parseChainProductId,
} from '@/lib/supplyChain'

interface Role {
  addr: string
  id: string
  name: string
  place: string
}

type ChainContract = Awaited<ReturnType<typeof getContract>>['contract']

type TraceStageRow = {
  label: string
  data?: Role
  completed?: boolean
  statusNote?: string
  timestamp?: string | null
  showArrow?: boolean
  icon?: ReactElement
}

type TrackMaterialsPanelProps = {
  chainProductId: number
  products: Record<number, ProductRow>
  productStages: Record<number, string>
  showQr: boolean
  stages: TraceStageRow[]
  onTrackAnother: () => void
  onHome: () => void
}

function TrackMaterialsPanel({
  chainProductId,
  products,
  productStages,
  showQr,
  stages,
  onTrackAnother,
  onHome,
}: TrackMaterialsPanelProps) {
  const qrWrapperRef = useRef<HTMLDivElement | null>(null)
  const product = products[chainProductId]

  const qrPayload = {
    id: product?.id,
    name: product?.name,
    description: product?.description,
    currentStage: productStages[chainProductId],
  }

  const handleDownloadQr = () => {
    const canvas = qrWrapperRef.current?.querySelector('canvas')
    if (!canvas) {
      showNotification('QR canvas not ready yet.', 'warning')
      return
    }
    const url = canvas.toDataURL('image/png')
    const link = document.createElement('a')
    link.href = url
    link.download = `product-${product?.id ?? chainProductId}-qr.png`
    link.click()
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-8 rounded-2xl border border-purple-500/25 bg-linear-to-br from-purple-500/10 via-transparent to-pink-500/10 p-8 dark:border-purple-400/20 dark:from-purple-500/15 dark:to-pink-500/10">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-xl border border-border bg-muted/60 backdrop-blur-sm">
              <svg aria-hidden="true" className="h-10 w-10 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <div>
              <h1 className="mb-2 text-3xl font-bold text-foreground">Product details</h1>
              <p className="text-sm text-muted-foreground">Track ID: #{product?.id}</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-border bg-card/80 p-4 dark:bg-card/60">
            <div className="mb-1 text-sm text-muted-foreground">Name</div>
            <div className="text-lg font-semibold text-foreground">{product?.name}</div>
          </div>
          <div className="rounded-lg border border-border bg-card/80 p-4 dark:bg-card/60">
            <div className="mb-1 text-sm text-muted-foreground">Description</div>
            <div className="text-lg font-semibold text-foreground">{product?.description}</div>
          </div>
          <div className="rounded-lg border border-border bg-card/80 p-4 dark:bg-card/60">
            <div className="mb-1 text-sm text-muted-foreground">Current stage</div>
            <div className="text-lg font-semibold text-foreground">{productStages[chainProductId]}</div>
          </div>
        </div>
      </div>

      <div className="mb-6 rounded-2xl border border-border bg-card p-8 shadow-sm">
        <h2 className="mb-6 flex items-center text-2xl font-bold text-foreground">
          <svg aria-hidden="true" className="mr-2 h-6 w-6 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
          </svg>
          Supply chain journey
        </h2>

        <div className="relative">
          <div className="absolute top-0 bottom-0 left-8 hidden w-0.5 bg-linear-to-b from-primary/60 via-purple-400/45 to-pink-400/50 md:block dark:from-primary/40" />

          <div className="space-y-8">
            {stages.map((stage, index) => {
              const isCompleted = stage.completed ?? Boolean(stage.data)
              return (
                <div key={index} className="relative flex items-start">
                  <div className="relative z-10 flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-purple-500 to-pink-500 text-white shadow-lg [&>svg]:text-white">
                    {stage.icon || (
                      <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/40 bg-background/90">
                        <span className="font-bold text-primary">{index + 1}</span>
                      </div>
                    )}
                  </div>

                  <div className="ml-6 flex-1 rounded-xl border border-border bg-muted/30 p-6 shadow-sm transition-shadow hover:shadow-md dark:bg-muted/20">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex flex-wrap items-center gap-2 text-lg font-bold text-foreground">
                        {stage.label}
                        {isCompleted && (
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                            ✓ Completed
                          </span>
                        )}
                      </h3>
                      {stage.timestamp && (
                        <span className="rounded-md bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                          Recorded: {stage.timestamp}
                        </span>
                      )}
                    </div>

                    {stage.data ? (
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                        <div className="rounded-lg border border-border bg-card p-3 shadow-sm">
                          <div className="mb-1 text-xs text-muted-foreground">ID</div>
                          <div className="font-semibold text-foreground">{String(stage.data.id)}</div>
                        </div>
                        <div className="rounded-lg border border-border bg-card p-3 shadow-sm">
                          <div className="mb-1 text-xs text-muted-foreground">Name</div>
                          <div className="font-semibold text-foreground">{stage.data.name}</div>
                        </div>
                        <div className="rounded-lg border border-border bg-card p-3 shadow-sm">
                          <div className="mb-1 text-xs text-muted-foreground">Location</div>
                          <div className="font-semibold text-foreground">{stage.data.place}</div>
                        </div>
                        <div className="rounded-lg border border-border bg-card p-3 shadow-sm md:col-span-3">
                          <div className="mb-1 text-xs text-muted-foreground">Address</div>
                          <div className="break-all font-mono text-xs text-foreground/90">{stage.data.addr}</div>
                        </div>
                      </div>
                    ) : isCompleted ? (
                      <div className="rounded border-l-4 border-emerald-500/60 bg-emerald-500/10 p-4 dark:bg-emerald-500/15">
                        <p className="font-medium text-emerald-900 dark:text-emerald-100">
                          {stage.statusNote ?? 'Recorded on-chain'}
                        </p>
                      </div>
                    ) : (
                      <div className="rounded border-l-4 border-amber-500/55 bg-amber-500/10 p-4 dark:bg-amber-500/15">
                        <p className="font-medium text-amber-900 dark:text-amber-100">
                          {stage.statusNote ?? 'Awaiting next step on-chain'}
                        </p>
                      </div>
                    )}
                  </div>

                  {stage.showArrow && index < stages.length - 1 && (
                    <div className="absolute top-16 left-8 hidden h-8 w-0.5 bg-linear-to-b from-purple-400/70 to-pink-400/60 md:block" />
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {showQr && (
        <div className="mb-6 rounded-2xl border border-border bg-card p-8 shadow-sm">
          <h2 className="mb-4 flex items-center text-2xl font-bold text-foreground">
            QR verification code
          </h2>
          <div className="flex flex-col items-center">
            <div ref={qrWrapperRef} className="rounded-xl border border-purple-500/25 bg-muted/30 p-6 dark:border-purple-400/20">
              <div className="rounded-lg bg-white p-4 shadow-inner dark:bg-white">
                <QRCodeCanvas value={JSON.stringify(qrPayload)} size={240} level="H" includeMargin={true} />
              </div>
              <p className="mt-4 text-center text-sm font-semibold text-muted-foreground">
                Scan to verify product metadata & stage
              </p>
            </div>
            <Button type="button" variant="outline" onClick={handleDownloadQr} className="mt-4 gap-2">
              <Download aria-hidden="true" className="h-4 w-4" />
              Download QR PNG
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row">
        <Button
          type="button"
          onClick={onTrackAnother}
          variant="outline"
          className="flex-1 border-emerald-500/35 bg-emerald-500/10 py-6 text-emerald-800 hover:bg-emerald-500/15 dark:text-emerald-200"
        >
          Track another item
        </Button>
        <Button type="button" variant="destructive" onClick={onHome} className="flex-1 py-6">
          Home
        </Button>
      </div>
    </div>
  )
}

export default function TrackMaterials() {
  const router = useRouter()
  const [currentAccount, setCurrentAccount] = useState('')
  const [loader, setLoader] = useState(true)
  const [supplyChain, setSupplyChain] = useState<ChainContract | null>(null)
  const [products, setProducts] = useState<{ [key: number]: ProductRow }>({})
  const [timelines, setTimelines] = useState<{ [key: number]: ProductTimelineRow }>({})
  const [productStages, setProductStages] = useState<{ [key: number]: string }>({})
  const [productIdInput, setProductIdInput] = useState('')
  const [tableFilter, setTableFilter] = useState('')
  const [trackedProductId, setTrackedProductId] = useState<number | null>(null)
  const [rms, setRMS] = useState<{ [key: number]: Role }>({})
  const [man, setMAN] = useState<{ [key: number]: Role }>({})
  const [dis, setDIS] = useState<{ [key: number]: Role }>({})
  const [ret, setRET] = useState<{ [key: number]: Role }>({})

  const loadBlockchainData = useCallback(async () => {
    try {
      setLoader(true)
      const { contract } = await getContract()
      const account = await getActiveAccount()
      setSupplyChain(contract)
      setCurrentAccount(account)

      const productCount = Number(await contract.methods.productCtr().call())
      const productsById: { [key: number]: ProductRow } = {}
      const stagesByProductId: { [key: number]: string } = {}
      const timelinesById: { [key: number]: ProductTimelineRow } = {}
      const hasTimelines = typeof contract.methods.ProductTimelines === 'function'

      for (let i = 0; i < productCount; i++) {
        const id = i + 1
        const raw = (await contract.methods.ProductStock(id).call()) as Record<string, unknown>
        productsById[id] = normalizeProduct(raw)
        stagesByProductId[id] = String(await contract.methods.showStage(id).call())
        if (hasTimelines) {
          try {
            const tlRaw = (await contract.methods.ProductTimelines(id).call()) as Record<string, unknown>
            timelinesById[id] = normalizeTimeline(tlRaw)
          } catch {
            timelinesById[id] = emptyProductTimeline
          }
        } else {
          timelinesById[id] = emptyProductTimeline
        }
      }

      setProducts(productsById)
      setProductStages(stagesByProductId)
      setTimelines(timelinesById)

      const [rmsCtrRaw, manCtrRaw, disCtrRaw, retCtrRaw] = await Promise.all([
        contract.methods.supplierCtr().call(),
        contract.methods.producerCtr().call(),
        contract.methods.distributorCtr().call(),
        contract.methods.sellerCtr().call(),
      ])

      const loadRoleMap = async (count: number, getter: (idx: number) => { call: () => Promise<Role> }) => {
        const map: { [key: number]: Role } = {}
        const list = await Promise.all(Array.from({ length: count }, (_, i) => getter(i + 1).call()))
        list.forEach((item, idx) => {
          map[idx + 1] = item
        })
        return map
      }

      const [rmsData, manData, disData, retData] = await Promise.all([
        loadRoleMap(Number(rmsCtrRaw), (i) => contract.methods.SUPPLIERS(i) as { call: () => Promise<Role> }),
        loadRoleMap(Number(manCtrRaw), (i) => contract.methods.PRODUCERS(i) as { call: () => Promise<Role> }),
        loadRoleMap(Number(disCtrRaw), (i) => contract.methods.DISTRIBUTORS(i) as { call: () => Promise<Role> }),
        loadRoleMap(Number(retCtrRaw), (i) => contract.methods.SELLERS(i) as { call: () => Promise<Role> }),
      ])

      setRMS(rmsData)
      setMAN(manData)
      setDIS(disData)
      setRET(retData)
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

  const filteredProductIds = useMemo(() => {
    const q = tableFilter.toLowerCase().trim()
    const ids = Object.keys(products).map((k) => Number.parseInt(k, 10))
    if (!q) return ids
    return ids.filter((id) => {
      const p = products[id]
      return (
        p.id.includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (productStages[id] ?? '').toLowerCase().includes(q)
      )
    })
  }, [products, productStages, tableFilter])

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

  const trackProduct = async (chainProductId: number) => {
    try {
      if (!supplyChain) {
        showNotification('Contract not ready. Refresh the page.', 'error')
        return
      }
      const ctr = Number(await supplyChain.methods.productCtr().call())
      if (!(chainProductId > 0 && chainProductId <= ctr)) {
        showNotification('Invalid product ID.', 'error')
        return
      }
      if (!products[chainProductId]) {
        showNotification('Product data not found. Wait for the list to load.', 'warning')
        return
      }
      setProductIdInput(chainProductId.toString())
      setTrackedProductId(chainProductId)
    } catch (err: unknown) {
      console.error('Error tracking product:', err)
      const parsedError = parseTransactionError(err)
      showNotification(parsedError.message, 'error')
    }
  }

  const handlerSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const parsedId = parseChainProductId(productIdInput)
    if (parsedId === null) {
      showNotification('Please enter a valid positive whole-number product ID.', 'error')
      return
    }
    await trackProduct(parsedId)
  }

  const resetTracking = () => {
    setTrackedProductId(null)
    setProductIdInput('')
  }

  const stageIcons = {
    created: (
      <svg aria-hidden="true" className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
      </svg>
    ),
    rms: (
      <svg aria-hidden="true" className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
      </svg>
    ),
    manufacture: (
      <svg aria-hidden="true" className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
      </svg>
    ),
    distribute: (
      <svg aria-hidden="true" className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
      </svg>
    ),
    retail: (
      <svg aria-hidden="true" className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
      </svg>
    ),
    sold: (
      <svg aria-hidden="true" className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  }

  if (trackedProductId !== null && products[trackedProductId]) {
    const p = products[trackedProductId]
    const tl = timelines[trackedProductId] ?? emptyProductTimeline
    const stageNum = Number(p.stage)
    const sellerId = Number(p.sellerId)
    const creatorProducer = tl.createdByProducerId > 0 ? man[tl.createdByProducerId] : undefined

    const traceStages: TraceStageRow[] = [
      {
        label: 'Order created on-chain',
        data: creatorProducer,
        completed: true,
        statusNote: 'Product batch registered on the blockchain — awaiting supplier handoff.',
        timestamp: formatChainTimestamp(tl.createdAt),
        showArrow: stageNum >= 1,
        icon: stageIcons.created,
      },
    ]

    if (stageNum >= 1) {
      traceStages.push({
        label: 'Supplied by',
        data: rms[Number(p.supplierId)],
        completed: true,
        timestamp: formatChainTimestamp(tl.suppliedAt),
        showArrow: stageNum >= 2,
        icon: stageIcons.rms,
      })
    }

    if (stageNum >= 2) {
      traceStages.push({
        label: 'Processed by producer',
        data: man[Number(p.producerId)],
        completed: true,
        timestamp: formatChainTimestamp(tl.processedAt),
        showArrow: stageNum >= 3,
        icon: stageIcons.manufacture,
      })
    }

    if (stageNum >= 3) {
      traceStages.push({
        label: 'Distributed by',
        data: dis[Number(p.distributorId)],
        completed: true,
        timestamp: formatChainTimestamp(tl.distributedAt),
        showArrow: true,
        icon: stageIcons.distribute,
      })

      traceStages.push(
        sellerId > 0
          ? {
              label: 'Listed by seller',
              data: ret[sellerId],
              completed: true,
              timestamp: formatChainTimestamp(tl.listedAt),
              showArrow: stageNum >= 4,
              icon: stageIcons.retail,
            }
          : {
              label: 'Seller listing',
              completed: false,
              statusNote: 'Delivered to retail lane — waiting for a registered seller to list for sale.',
              showArrow: false,
              icon: stageIcons.retail,
            },
      )
    }

    if (stageNum >= 4) {
      traceStages.push({
        label: 'Sold to consumer',
        completed: true,
        statusNote: 'Verified final sale recorded on-chain by the listing seller.',
        timestamp: formatChainTimestamp(tl.soldAt),
        showArrow: false,
        icon: stageIcons.sold,
      })
    }

    return (
      <DashboardPageShell heading="Track Materials" subheading="Traceability">
        <TrackMaterialsPanel
          chainProductId={trackedProductId}
          products={products}
          productStages={productStages}
          showQr={true}
          stages={traceStages}
          onTrackAnother={resetTracking}
          onHome={() => router.push('/')}
        />
      </DashboardPageShell>
    )
  }

  return (
    <DashboardPageShell heading="Track Materials" subheading="Traceability">
      <div className="mx-auto max-w-6xl">
        {/* Header */}
        <div className="mb-6 rounded-2xl border bg-card p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-linear-to-br from-purple-500 to-pink-500 shadow-lg">
                <svg aria-hidden="true" className="h-8 w-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                </svg>
              </div>
              <div>
                <h1 className="text-3xl font-bold text-foreground">Track Materials</h1>
                <p className="text-sm text-muted-foreground">Follow a product across the supply chain with timestamps & QR verification</p>
              </div>
            </div>
            <Button type="button" variant="destructive" onClick={() => router.push('/')} className="flex items-center">
              <svg aria-hidden="true" className="mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
              Home
            </Button>
          </div>
          <div className="font-mono text-xs text-muted-foreground">
            Account: {currentAccount}
          </div>
        </div>

        {/* Search Section */}
        <Card className="mb-6 shadow-sm">
          <CardHeader>
            <CardTitle className="text-foreground">Look up product by ID</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlerSubmit} className="flex gap-3">
              <div className="relative flex-1">
                <label htmlFor="track-product-id" className="sr-only">
                  Product ID
                </label>
                <Input
                  id="track-product-id"
                  className="py-6 text-base"
                  type="text"
                  inputMode="numeric"
                  onChange={(e) => setProductIdInput(e.target.value)}
                  placeholder="Enter product ID (e.g., 1, 2, 3…)"
                  value={productIdInput}
                  required
                />
              </div>
              <Button type="submit" className="px-8 py-6">
                Track
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Products table */}
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <div className="flex items-center gap-2">
              <CardTitle className="text-foreground">Products on chain</CardTitle>
              <Badge variant="secondary">Total: {Object.keys(products).length}</Badge>
            </div>
            {Object.keys(products).length > 0 && (
              <Input
                type="search"
                aria-label="Filter products by name, description, or stage"
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
                placeholder="Filter by name, description, or stage…"
                className="max-w-xs"
              />
            )}
          </CardHeader>
          <CardContent>
            {Object.keys(products).length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-lg text-muted-foreground">No products yet</p>
                <p className="mt-2 text-sm text-muted-foreground/80">Add one from Order Materials</p>
              </div>
            ) : filteredProductIds.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No products matched &quot;{tableFilter}&quot;.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ID</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Current Stage</TableHead>
                    <TableHead>Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredProductIds.map((chainProductId) => {
                    const stage = productStages[chainProductId]
                    return (
                      <TableRow
                        key={chainProductId}
                        className="cursor-pointer hover:bg-muted/50"
                        onClick={() => trackProduct(chainProductId)}
                      >
                        <TableCell className="font-semibold">{products[chainProductId].id}</TableCell>
                        <TableCell className="font-medium">{products[chainProductId].name}</TableCell>
                        <TableCell className="max-w-xs truncate">{products[chainProductId].description}</TableCell>
                        <TableCell>
                          <Badge className={getStageBadgeClass(stage)}>{stage}</Badge>
                        </TableCell>
                        <TableCell>
                          <Button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              void trackProduct(chainProductId)
                            }}
                            size="sm"
                            variant="outline"
                          >
                            View Details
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
      </div>
    </DashboardPageShell>
  )
}
