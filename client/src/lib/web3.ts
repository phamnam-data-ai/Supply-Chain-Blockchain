import Web3, { type AbiFragment } from 'web3'
import { SupplyChainArtifact } from './contracts'
import deployments from '../deployments.json'

export interface RequestArguments {
  method: string
  params?: readonly unknown[] | object
}

export interface EthereumProvider {
  request: (args: RequestArguments) => Promise<unknown>
  on?: (event: string, handler: (...args: unknown[]) => void) => void
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void
}

declare global {
  interface Window {
    ethereum?: EthereumProvider
    web3?: Web3
  }
}

let pendingAccountsRequest: Promise<string[]> | null = null

async function requestAccountsOnce(provider: EthereumProvider): Promise<string[]> {
  if (!pendingAccountsRequest) {
    pendingAccountsRequest = (provider.request({ method: 'eth_requestAccounts' }) as Promise<string[]>).finally(() => {
      pendingAccountsRequest = null
    })
  }
  return pendingAccountsRequest
}

export const loadWeb3 = async (promptConnect = false): Promise<void> => {
  if (typeof window === 'undefined') return

  if (window.ethereum) {
    window.web3 = new Web3(window.ethereum)
    if (promptConnect) {
      await requestAccountsOnce(window.ethereum)
    }
  } else if (window.web3) {
    window.web3 = new Web3(window.web3.currentProvider)
  }
}

/** Non-interactive check for an already connected wallet address. */
export const getSilentAccount = async (): Promise<string | null> => {
  if (typeof window === 'undefined' || !window.ethereum) return null
  try {
    const existing = (await window.ethereum.request({ method: 'eth_accounts' })) as string[]
    return existing && existing.length > 0 ? existing[0] : null
  } catch {
    return null
  }
}

export const getActiveAccount = async (): Promise<string> => {
  if (typeof window === 'undefined' || !window.ethereum) {
    throw new Error('MetaMask is not installed. Please install MetaMask to connect a wallet.')
  }

  const existing = (await window.ethereum.request({ method: 'eth_accounts' })) as string[]
  if (existing && existing.length > 0) return existing[0]

  const requested = await requestAccountsOnce(window.ethereum)
  if (requested && requested.length > 0) return requested[0]

  throw new Error('No active account found. Please connect MetaMask.')
}

export const getCurrentChainId = async (): Promise<string | null> => {
  if (typeof window === 'undefined' || !window.ethereum) return null
  try {
    const hexChainId = (await window.ethereum.request({ method: 'eth_chainId' })) as string
    return Number.parseInt(hexChainId, 16).toString()
  } catch {
    return null
  }
}

export const getContract = async () => {
  if (typeof window === 'undefined' || (!window.ethereum && !window.web3)) {
    throw new Error('MetaMask is not installed. Please install MetaMask to interact with the blockchain.')
  }

  if (!window.web3) {
    await loadWeb3(false)
  }

  const web3 = window.web3
  if (!web3) {
    throw new Error('Web3 provider could not be initialized.')
  }

  const chainId = await web3.eth.getChainId()
  const chainIdStr = chainId.toString()
  const networks = deployments.networks as Record<string, { SupplyChain?: { address?: string } }>
  const networkData = networks[chainIdStr]

  if (networkData?.SupplyChain?.address) {
    const abi = SupplyChainArtifact.abi as unknown as AbiFragment[]
    const contract = new web3.eth.Contract(abi, networkData.SupplyChain.address)
    return { contract, web3, chainId: chainIdStr, address: networkData.SupplyChain.address, isReadOnlyRpc: false }
  }

  const availableNetworks = Object.keys(deployments.networks).join(', ')
  throw new Error(
    `Contract not found on chainId ${chainIdStr}.\n\n` +
      `Available networks: ${availableNetworks || 'none'}\n` +
      `Please switch MetaMask to one of these networks or deploy the contract to chainId ${chainIdStr}.\n\n` +
      `To deploy: cd backend && npx hardhat run scripts/deploy.ts --network ganache`,
  )
}

/**
 * Read-only contract instance for public consumer verification (Dashboard & Track Materials).
 * Uses injected wallet if available on a deployed chain; otherwise falls back to direct HTTP RPC
 * so consumers scanning a QR code do not need MetaMask installed.
 */
export const getReadOnlyContract = async () => {
  const abi = SupplyChainArtifact.abi as unknown as AbiFragment[]
  const networks = deployments.networks as Record<string, { SupplyChain?: { address?: string } }>

  if (typeof window !== 'undefined' && window.ethereum) {
    try {
      const walletWeb3 = new Web3(window.ethereum)
      const chainIdStr = (await walletWeb3.eth.getChainId()).toString()
      const addr = networks[chainIdStr]?.SupplyChain?.address
      if (addr) {
        const code = await walletWeb3.eth.getCode(addr)
        if (code && code !== '0x' && code !== '0x0') {
          const contract = new walletWeb3.eth.Contract(abi, addr)
          return { contract, web3: walletWeb3, chainId: chainIdStr, address: addr, isReadOnlyRpc: false }
        }
      }
    } catch {
      // Fall through to HTTP RPC endpoints
    }
  }

  const candidateUrls = [
    process.env.NEXT_PUBLIC_RPC_URL,
    'http://127.0.0.1:7545',
    'http://127.0.0.1:8545',
  ].filter((u): u is string => Boolean(u))

  for (const rpcUrl of candidateUrls) {
    try {
      const rpcWeb3 = new Web3(rpcUrl)
      const chainIdStr = (await rpcWeb3.eth.getChainId()).toString()
      const addr = networks[chainIdStr]?.SupplyChain?.address
      if (addr) {
        const code = await rpcWeb3.eth.getCode(addr)
        if (code && code !== '0x' && code !== '0x0') {
          const contract = new rpcWeb3.eth.Contract(abi, addr)
          return { contract, web3: rpcWeb3, chainId: chainIdStr, address: addr, isReadOnlyRpc: true }
        }
      }
    } catch {
      // Try next candidate RPC URL
    }
  }

  return getContract()
}

export const switchToNetwork = async (chainId: string | number) => {
  if (typeof window === 'undefined' || !window.ethereum) {
    throw new Error('MetaMask is not installed')
  }

  const chainIdNum = Number(chainId)
  const chainIdHex = `0x${chainIdNum.toString(16)}`

  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: chainIdHex }],
    })
  } catch (switchError: unknown) {
    const code = (switchError as { code?: number } | null)?.code
    if (code === 4902) {
      try {
        await window.ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: chainIdHex,
              chainName: chainIdNum === 1337 || chainIdNum === 5777 ? 'Ganache Local' : 'Hardhat Local',
              nativeCurrency: {
                name: 'ETH',
                symbol: 'ETH',
                decimals: 18,
              },
              rpcUrls:
                chainIdNum === 1337 || chainIdNum === 5777
                  ? ['http://127.0.0.1:7545']
                  : ['http://127.0.0.1:8545'],
            },
          ],
        })
      } catch {
        throw new Error('Failed to add network to MetaMask')
      }
    } else {
      throw switchError
    }
  }
}
