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

export type ProductMetaRow = {
  batchCode: string
  expiryDate: number
  dataHash: string
  isRecalled: boolean
  recallReason: string
  recalledAt: number
}

export type StageTxProof = {
  txHash: string
  blockNumber: number
}

export type ProductEventProofs = {
  created?: StageTxProof
  supplied?: StageTxProof
  processed?: StageTxProof
  distributed?: StageTxProof
  listed?: StageTxProof
  sold?: StageTxProof
  recalled?: StageTxProof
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

export const emptyProductMeta: ProductMetaRow = {
  batchCode: '',
  expiryDate: 0,
  dataHash: '',
  isRecalled: false,
  recallReason: '',
  recalledAt: 0,
}

const ZERO_BYTES32 = '0x0000000000000000000000000000000000000000000000000000000000000000'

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

export function normalizeProductMeta(raw: Record<string, unknown> | null | undefined): ProductMetaRow {
  if (!raw) return emptyProductMeta
  const rawHash = String(raw.dataHash ?? raw[2] ?? '')
  return {
    batchCode: String(raw.batchCode ?? raw[0] ?? ''),
    expiryDate: Number(raw.expiryDate ?? raw[1] ?? 0),
    dataHash: rawHash && rawHash !== ZERO_BYTES32 ? rawHash : '',
    isRecalled: Boolean(raw.isRecalled ?? raw[3] ?? false),
    recallReason: String(raw.recallReason ?? raw[4] ?? ''),
    recalledAt: Number(raw.recalledAt ?? raw[5] ?? 0),
  }
}

type EventLogLike = {
  event?: string
  transactionHash?: string
  blockNumber?: bigint | number | string
  returnValues?: Record<string, unknown>
}

type PastEventsContract = {
  getPastEvents: (
    event: string,
    options: { fromBlock: number; toBlock: string },
  ) => Promise<(string | EventLogLike)[]>
}

/** Reads Solidity event logs to extract real Transaction Hashes & Block Numbers for each stage. */
export async function fetchProductEventProofs(
  contract: unknown,
  productId: number,
): Promise<ProductEventProofs> {
  const proofs: ProductEventProofs = {}
  try {
    const c = contract as PastEventsContract
    if (typeof c.getPastEvents !== 'function') return proofs

    const logs = await c.getPastEvents('allEvents', { fromBlock: 0, toBlock: 'latest' })
    let sawFirstForSale = false

    for (const item of logs) {
      if (typeof item === 'string' || !item?.returnValues) continue
      const pid = Number(item.returnValues.productId ?? -1)
      if (pid !== productId || !item.transactionHash) continue

      const proof: StageTxProof = {
        txHash: String(item.transactionHash),
        blockNumber: Number(item.blockNumber ?? 0),
      }

      if (item.event === 'ProductAdded') {
        proofs.created = proof
      } else if (item.event === 'ProductRecalled') {
        proofs.recalled = proof
      } else if (item.event === 'ProductStageUpdated') {
        const st = Number(item.returnValues.stage ?? -1)
        if (st === 1) proofs.supplied = proof
        else if (st === 2) proofs.processed = proof
        else if (st === 3) {
          if (!sawFirstForSale) {
            proofs.distributed = proof
            sawFirstForSale = true
          } else {
            proofs.listed = proof
          }
        } else if (st === 4) proofs.sold = proof
      }
    }
  } catch {
    // Gracefully return partial/empty proofs if provider does not support log queries
  }
  return proofs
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

/** Formats an on-chain Unix timestamp (seconds) into a calendar date string (for expiry dates). */
export function formatChainDate(unixSeconds: number | string | undefined): string | null {
  const sec = Number(unixSeconds ?? 0)
  if (!Number.isFinite(sec) || sec <= 0) return null
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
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

/** Shortens a 32-byte transaction or certificate hash like 0x8f3c12a0…91a2. */
export function shortenHash(hash: string): string {
  if (!hash || hash.length < 18) return hash
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`
}

/** Badge styles for `showStage()` labels from the contract. */
export function getStageBadgeClass(stageLabel: string): string {
  const label = stageLabel ?? ''
  if (label.includes('Recalled'))
    return 'border border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300 font-semibold'
  if (label.includes('Expired'))
    return 'border border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300 font-semibold'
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
