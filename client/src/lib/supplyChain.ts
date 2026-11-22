/** Shape returned by `ProductStock` after normalization (ABI camelCase + legacy aliases). */
export type ProductRow = {
  id: string
  name: string
  description: string
  supplierId: string
  producerId: string
  distributorId: string
  sellerId: string
  /** STAGE enum index from chain: 0 Created … 4 Sold */
  stage: string
}

export type ProductTimelineRow = {
  createdByProducerId: number
  createdAt: number
  suppliedAt: number
  processedAt: number
  distributedAt: number
  listedAt: number
  soldAt: number
}

export const emptyProductTimeline: ProductTimelineRow = {
  createdByProducerId: 0,
  createdAt: 0,
  suppliedAt: 0,
  processedAt: 0,
  distributedAt: 0,
  listedAt: 0,
  soldAt: 0,
}

export function normalizeProduct(raw: Record<string, unknown>): ProductRow {
  const num = (v: unknown) => String(v ?? '0')
  return {
    id: num(raw.id),
    name: String(raw.name ?? ''),
    description: String(raw.description ?? ''),
    supplierId: num(raw.supplierId ?? raw.RMSid),
    producerId: num(raw.producerId ?? raw.MANid),
    distributorId: num(raw.distributorId ?? raw.DISid),
    sellerId: num(raw.sellerId ?? raw.RETid),
    stage: num(raw.stage),
  }
}

export function normalizeTimeline(raw: Record<string, unknown> | null | undefined): ProductTimelineRow {
  if (!raw) return emptyProductTimeline
  const n = (v: unknown) => Number(v ?? 0)
  return {
    createdByProducerId: n(raw.createdByProducerId ?? raw[0]),
    createdAt: n(raw.createdAt ?? raw[1]),
    suppliedAt: n(raw.suppliedAt ?? raw[2]),
    processedAt: n(raw.processedAt ?? raw[3]),
    distributedAt: n(raw.distributedAt ?? raw[4]),
    listedAt: n(raw.listedAt ?? raw[5]),
    soldAt: n(raw.soldAt ?? raw[6]),
  }
}

/** Formats an on-chain Unix timestamp (seconds) into a concise local date/time string. */
export function formatChainTimestamp(unixSeconds: number | string | undefined): string | null {
  const sec = Number(unixSeconds ?? 0)
  if (!Number.isFinite(sec) || sec <= 0) return null
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(sec * 1000))
}

/** Trimmed digits-only base-10 id, must be a safe positive integer (matches on-chain product id). */
export function parseChainProductId(raw: string): number | null {
  const t = raw.trim()
  if (!/^\d+$/.test(t)) return null
  const n = Number.parseInt(t, 10)
  if (!Number.isSafeInteger(n) || n <= 0) return null
  return n
}

/** Shortens an Ethereum address like 0x1234…abcd. */
export function shortenAddress(addr: string): string {
  if (!addr || addr.length < 12) return addr
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}

/** Badge styles for `showStage()` labels from the contract. */
export function getStageBadgeClass(stageLabel: string): string {
  const label = stageLabel ?? ''
  if (label.includes('Created'))
    return 'border border-blue-500/30 bg-blue-500/15 text-blue-700 dark:text-blue-300'
  if (label.includes('Processing'))
    return 'border border-yellow-500/30 bg-yellow-500/15 text-yellow-800 dark:text-yellow-300'
  if (label.includes('Transit'))
    return 'border border-purple-500/30 bg-purple-500/15 text-purple-700 dark:text-purple-300'
  if (label.includes('Unlisted'))
    return 'border border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300'
  if (label.includes('For Sale'))
    return 'border border-orange-500/30 bg-orange-500/15 text-orange-700 dark:text-orange-300'
  if (label.includes('Sold'))
    return 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
  return 'border border-muted-foreground/25 bg-muted/50 text-foreground'
}
