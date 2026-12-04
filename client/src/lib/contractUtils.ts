import { getActiveAccount, getReadOnlyContract } from './web3'

export interface ActorRoleFlags {
  isOwner: boolean
  isSupplier: boolean
  isProducer: boolean
  isDistributor: boolean
  isSeller: boolean
}

const emptyRoleFlags: ActorRoleFlags = {
  isOwner: false,
  isSupplier: false,
  isProducer: false,
  isDistributor: false,
  isSeller: false,
}

export const checkIsOwner = async (addressOverride?: string | null): Promise<boolean> => {
  try {
    const { contract } = await getReadOnlyContract()
    const account = addressOverride ?? (await getActiveAccount())
    if (!account) return false
    const owner = String(await contract.methods.owner().call())
    return owner.toLowerCase() === account.toLowerCase()
  } catch (err) {
    console.error('Error checking owner:', err)
    return false
  }
}

export const getContractOwner = async (): Promise<string | null> => {
  try {
    const { contract } = await getReadOnlyContract()
    return String(await contract.methods.owner().call())
  } catch (err) {
    console.error('Error getting owner:', err)
    return null
  }
}

/** Fetch all role flags for an address (uses `getActorRoles` with fallback for older deployments). */
export const getWalletRoleFlags = async (addressOverride?: string | null): Promise<ActorRoleFlags> => {
  try {
    const { contract } = await getReadOnlyContract()
    const account = addressOverride ?? (await getActiveAccount())
    if (!account) return emptyRoleFlags
    const normalized = account.toLowerCase()

    if (typeof contract.methods.getActorRoles === 'function') {
      try {
        const res = (await contract.methods.getActorRoles(account).call()) as Record<string, unknown>
        return {
          isOwner: Boolean(res.isOwnerRole ?? res[0]),
          isSupplier: Boolean(res.isSupplier ?? res[1]),
          isProducer: Boolean(res.isProducer ?? res[2]),
          isDistributor: Boolean(res.isDistributor ?? res[3]),
          isSeller: Boolean(res.isSeller ?? res[4]),
        }
      } catch {
        // Fallback when talking to an older deployed SupplyChain instance without getActorRoles
      }
    }

    const [ownerRaw, supCnt, prodCnt, distCnt, sellCnt] = await Promise.all([
      contract.methods.owner().call(),
      contract.methods.supplierCtr().call(),
      contract.methods.producerCtr().call(),
      contract.methods.distributorCtr().call(),
      contract.methods.sellerCtr().call(),
    ])

    const checkMapping = async (
      count: number,
      getter: (index: number) => { call: () => Promise<unknown> },
    ): Promise<boolean> => {
      for (let i = 1; i <= count; i++) {
        const row = (await getter(i).call()) as { addr?: string }
        if (String(row?.addr ?? '').toLowerCase() === normalized) return true
      }
      return false
    }

    const [isSupplier, isProducer, isDistributor, isSeller] = await Promise.all([
      checkMapping(Number(supCnt), (i) => contract.methods.SUPPLIERS(i)),
      checkMapping(Number(prodCnt), (i) => contract.methods.PRODUCERS(i)),
      checkMapping(Number(distCnt), (i) => contract.methods.DISTRIBUTORS(i)),
      checkMapping(Number(sellCnt), (i) => contract.methods.SELLERS(i)),
    ])

    return {
      isOwner: String(ownerRaw).toLowerCase() === normalized,
      isSupplier,
      isProducer,
      isDistributor,
      isSeller,
    }
  } catch (err) {
    console.error('Error checking wallet roles:', err)
    return emptyRoleFlags
  }
}

/** True if the active wallet is registered as a producer on the contract. */
export const checkIsRegisteredProducer = async (): Promise<boolean> => {
  const flags = await getWalletRoleFlags()
  return flags.isProducer
}
