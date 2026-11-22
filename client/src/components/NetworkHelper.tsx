'use client'

import { useState, useEffect } from 'react'
import { showNotification } from './Notification'
import { switchToNetwork } from '@/lib/web3'
import deployments from '../deployments.json'

export default function NetworkHelper() {
  const [showHelper, setShowHelper] = useState(false)
  const [currentNetwork, setCurrentNetwork] = useState<string>('')
  const availableNetworks = Object.keys(deployments.networks)
  const primaryNetwork = availableNetworks[0] ?? '1337'

  useEffect(() => {
    const checkNetwork = async () => {
      if (window.ethereum) {
        try {
          const networkId = (await window.ethereum.request({ method: 'eth_chainId' })) as string
          const chainId = Number.parseInt(networkId, 16).toString()
          setCurrentNetwork(chainId)

          const deployedChains = Object.keys(deployments.networks)
          setShowHelper(deployedChains.length > 0 && !deployedChains.includes(chainId))
        } catch (err) {
          console.error('Error checking network:', err)
        }
      }
    }

    void checkNetwork()

    const handleChainChanged = () => window.location.reload()
    const handleAccountsChanged = () => window.location.reload()

    window.ethereum?.on?.('chainChanged', handleChainChanged)
    window.ethereum?.on?.('accountsChanged', handleAccountsChanged)

    return () => {
      window.ethereum?.removeListener?.('chainChanged', handleChainChanged)
      window.ethereum?.removeListener?.('accountsChanged', handleAccountsChanged)
    }
  }, [])

  const handleSwitchNetwork = async (targetChainId: string) => {
    try {
      await switchToNetwork(targetChainId)
      setShowHelper(false)
      window.location.reload()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error'
      showNotification(`Failed to switch network: ${msg}`, 'error')
    }
  }

  if (!showHelper) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 bottom-4 z-40 max-w-md rounded-xl border border-amber-500/40 border-l-4 border-l-amber-500 bg-amber-50 p-4 text-amber-900 shadow-lg dark:bg-amber-950/95 dark:text-amber-100"
    >
      <div className="flex items-start">
        <div className="shrink-0">
          <svg aria-hidden="true" className="h-5 w-5 text-amber-500" viewBox="0 0 20 20" fill="currentColor">
            <path
              fillRule="evenodd"
              d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
              clipRule="evenodd"
            />
          </svg>
        </div>
        <div className="ml-3 flex-1">
          <h2 className="text-sm font-semibold">Wrong Network Detected</h2>
          <p className="mt-1 text-xs leading-relaxed opacity-90">
            Connected to chain ID <span className="font-mono font-semibold">{currentNetwork || 'unknown'}</span>, while
            the contract is deployed on chain ID{' '}
            <span className="font-mono font-semibold">{availableNetworks.join(', ')}</span>.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {availableNetworks.map((netId) => (
              <button
                key={netId}
                type="button"
                onClick={() => handleSwitchNetwork(netId)}
                className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-600"
              >
                Switch to {netId}
              </button>
            ))}
            {availableNetworks.length === 0 && (
              <button
                type="button"
                onClick={() => handleSwitchNetwork(primaryNetwork)}
                className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-600"
              >
                Switch to {primaryNetwork}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowHelper(false)}
              className="px-2 py-1 text-xs font-medium underline-offset-2 hover:underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
