import { expect } from 'chai'
import { ethers } from 'hardhat'

describe('SupplyChain', () => {
  async function deployFixture() {
    const [owner, supplier, producer, distributor, seller, secondSeller, other] = await ethers.getSigners()
    const SupplyChain = await ethers.getContractFactory('SupplyChain')
    const supplyChain = await SupplyChain.deploy()
    await supplyChain.waitForDeployment()

    return { supplyChain, owner, supplier, producer, distributor, seller, secondSeller, other }
  }

  async function registerDefaultActors(fixture: Awaited<ReturnType<typeof deployFixture>>) {
    const { supplyChain, owner, supplier, producer, distributor, seller } = fixture
    await supplyChain.connect(owner).addSupplier(supplier.address, 'Acme Supply', 'Hanoi')
    await supplyChain.connect(owner).addProducer(producer.address, 'Fab Inc', 'Da Nang')
    await supplyChain.connect(owner).addDistributor(distributor.address, 'LogiCo', 'Ho Chi Minh City')
    await supplyChain.connect(owner).addSeller(seller.address, 'Retail One', 'Can Tho')
  }

  it('sets the deployer as owner', async () => {
    const { supplyChain, owner } = await deployFixture()
    const contractOwner = await supplyChain.owner()
    expect(contractOwner).to.equal(owner.address)
  })

  it('reverts addProduct when roles are not registered', async () => {
    const { supplyChain, producer } = await deployFixture()

    await expect(
      supplyChain.connect(producer).addProduct('Steel coil', 'Batch A'),
    ).to.be.revertedWith('All roles required')
  })

  it('reverts addProduct for owner when owner is not a registered producer', async () => {
    const fixture = await deployFixture()
    await registerDefaultActors(fixture)

    await expect(fixture.supplyChain.connect(fixture.owner).addProduct('Steel coil', 'Batch A')).to.be.revertedWith(
      'Not producer',
    )
  })

  it('prevents duplicate registration in the same role and empty actor details', async () => {
    const { supplyChain, owner, supplier } = await deployFixture()

    await expect(
      supplyChain.connect(owner).addSupplier(supplier.address, '', 'Hanoi'),
    ).to.be.revertedWith('Name and place required')

    await supplyChain.connect(owner).addSupplier(supplier.address, 'Acme Supply', 'Hanoi')

    await expect(
      supplyChain.connect(owner).addSupplier(supplier.address, 'Acme Duplicate', 'Hanoi'),
    ).to.be.revertedWith('Already registered as supplier')

    await expect(
      supplyChain.connect(owner).addProducer(supplier.address, 'Acme Producer Div', 'Hanoi'),
    ).to.not.be.reverted

    const roles = await supplyChain.getActorRoles(supplier.address)
    expect(roles.isSupplier).to.equal(true)
    expect(roles.isProducer).to.equal(true)
    expect(roles.isDistributor).to.equal(false)
  })

  it('allows producer to add product with batch code, expiry, and cryptographic hash', async () => {
    const fixture = await deployFixture()
    await registerDefaultActors(fixture)
    const { supplyChain, producer } = fixture

    await expect(supplyChain.connect(producer).addProduct('', 'Batch A')).to.be.revertedWith('Product name required')

    const latestBlock = await ethers.provider.getBlock('latest')
    const futureExpiry = BigInt((latestBlock?.timestamp ?? 0) + 86400 * 30)

    await expect(
      supplyChain
        .connect(producer)
        .addProductWithDetails('Arabica Coffee 500g', 'Cau Dat washed process', 'LOT-CF-01', futureExpiry),
    ).to.not.be.reverted

    const ctr = await supplyChain.productCtr()
    expect(ctr).to.equal(1n)

    const product = await supplyChain.ProductStock(1)
    expect(product.name).to.equal('Arabica Coffee 500g')

    const meta = await supplyChain.ProductMetadata(1)
    expect(meta.batchCode).to.equal('LOT-CF-01')
    expect(meta.expiryDate).to.equal(futureExpiry)
    expect(meta.dataHash).to.not.equal(ethers.ZeroHash)
    expect(meta.isRecalled).to.equal(false)
  })

  it('progresses through supply chain stages, records timestamps, and enforces listing rules', async () => {
    const fixture = await deployFixture()
    await registerDefaultActors(fixture)
    const { supplyChain, owner, supplier, producer, distributor, seller, secondSeller } = fixture
    await supplyChain.connect(owner).addSeller(secondSeller.address, 'Retail Two', 'Hai Phong')

    await supplyChain.connect(producer).addProduct('Steel coil', 'Batch A')

    await supplyChain.connect(supplier).supplyProduct(1)
    expect(await supplyChain.showStage(1)).to.equal('Processing Stage')

    await supplyChain.connect(producer).processProduct(1)
    expect(await supplyChain.showStage(1)).to.equal('In Transit Stage')

    await supplyChain.connect(distributor).distributeProduct(1)
    expect(await supplyChain.showStage(1)).to.equal('For Sale (Unlisted)')

    await expect(supplyChain.connect(seller).markProductSold(1)).to.be.revertedWith('Not listed yet')

    await supplyChain.connect(seller).listForSale(1)
    expect(await supplyChain.showStage(1)).to.equal('For Sale Stage')

    await expect(supplyChain.connect(secondSeller).listForSale(1)).to.be.revertedWith('Already listed')
    await expect(supplyChain.connect(secondSeller).markProductSold(1)).to.be.revertedWith('Wrong seller')

    await supplyChain.connect(seller).markProductSold(1)
    expect(await supplyChain.showStage(1)).to.equal('Product Sold')
  })

  it('blocks transactions when a product batch is recalled by owner or creator producer', async () => {
    const fixture = await deployFixture()
    await registerDefaultActors(fixture)
    const { supplyChain, supplier, producer, other } = fixture

    await supplyChain.connect(producer).addProduct('Organic Milk', 'Batch M1')

    await expect(
      supplyChain.connect(other).recallProduct(1, 'Unauthorized attempt'),
    ).to.be.revertedWith('Only owner or creator producer')

    await supplyChain.connect(producer).recallProduct(1, 'Cold-chain temperature breach detected')
    expect(await supplyChain.showStage(1)).to.equal('Recalled')

    await expect(supplyChain.connect(supplier).supplyProduct(1)).to.be.revertedWith('Product recalled')
  })

  it('blocks transactions automatically after product expiry timestamp passes', async () => {
    const fixture = await deployFixture()
    await registerDefaultActors(fixture)
    const { supplyChain, supplier, producer } = fixture

    const latestBlock = await ethers.provider.getBlock('latest')
    const shortExpiry = BigInt((latestBlock?.timestamp ?? 0) + 60)

    await supplyChain
      .connect(producer)
      .addProductWithDetails('Fresh Vaccine Vial', 'Keep at 2-8C', 'LOT-VX-99', shortExpiry)

    await ethers.provider.send('evm_increaseTime', [120])
    await ethers.provider.send('evm_mine', [])

    expect(await supplyChain.showStage(1)).to.equal('Expired')
    await expect(supplyChain.connect(supplier).supplyProduct(1)).to.be.revertedWith('Product expired')
  })

  it('reverts showStage for out-of-range product IDs', async () => {
    const fixture = await deployFixture()
    await registerDefaultActors(fixture)
    await fixture.supplyChain.connect(fixture.producer).addProduct('Steel coil', 'Batch A')

    await expect(fixture.supplyChain.showStage(0)).to.be.revertedWith('Invalid product id')
    await expect(fixture.supplyChain.showStage(99)).to.be.revertedWith('Invalid product id')
  })
})
