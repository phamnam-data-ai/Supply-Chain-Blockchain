import { ethers } from 'hardhat'
import * as fs from 'fs'
import * as path from 'path'

async function main() {
  console.log('Deploying SupplyChain contract...')

  const [deployer] = await ethers.getSigners()
  console.log('Deploying with account:', deployer.address)

  const balance = await ethers.provider.getBalance(deployer.address)
  console.log('Account balance:', ethers.formatEther(balance), 'ETH')

  if (balance === 0n) {
    throw new Error('Account has no funds. Please fund the account or use a different account.')
  }

  const SupplyChain = await ethers.getContractFactory('SupplyChain')
  const supplyChain = await SupplyChain.deploy()

  await supplyChain.waitForDeployment()

  const address = await supplyChain.getAddress()
  const network = await ethers.provider.getNetwork()
  const chainId = network.chainId.toString()

  console.log('SupplyChain deployed to:', address)
  console.log('Network chain ID:', chainId)

  // Update deployments.json
  const deploymentsPath = path.join(__dirname, '../../client/src/deployments.json')
  const deployments = fs.existsSync(deploymentsPath)
    ? JSON.parse(fs.readFileSync(deploymentsPath, 'utf8'))
    : { networks: {} }

  if (!deployments.networks) {
    deployments.networks = {}
  }
  if (!deployments.networks[chainId]) {
    deployments.networks[chainId] = {}
  }

  deployments.networks[chainId].SupplyChain = {
    address,
  }

  fs.writeFileSync(deploymentsPath, JSON.stringify(deployments, null, 2) + '\n')
  console.log('Deployment info saved to client/src/deployments.json')

  // Sync public artifact copy if present
  const srcArtifact = path.join(
    __dirname,
    '../../client/src/artifacts/contracts/SupplyChain.sol/SupplyChain.json',
  )
  const publicArtifact = path.join(__dirname, '../../client/public/artifacts/SupplyChain.json')
  if (fs.existsSync(srcArtifact) && fs.existsSync(path.dirname(publicArtifact))) {
    fs.copyFileSync(srcArtifact, publicArtifact)
    console.log('Artifact synced to client/public/artifacts/SupplyChain.json')
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
