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

    // Allowing same wallet in a different role supports single-wallet local testing
    await expect(
      supplyChain.connect(owner).addProducer(supplier.address, 'Acme Producer Div', 'Hanoi'),
    ).to.not.be.reverted

    const roles = await supplyChain.getActorRoles(supplier.address)
    expect(roles.isSupplier).to.equal(true)
    expect(roles.isProducer).to.equal(true)
    expect(roles.isDistributor).to.equal(false)
  })

  it('allows producer to add a product after registering all roles and records timeline', async () => {
    const fixture = await deployFixture()
    await registerDefaultActors(fixture)
    const { supplyChain, producer } = fixture

    await expect(supplyChain.connect(producer).addProduct('', 'Batch A')).to.be.revertedWith('Product name required')

    await expect(
      supplyChain.connect(producer).addProduct('Steel coil', 'Batch A'),
    ).to.not.be.reverted

    const ctr = await supplyChain.productCtr()
    expect(ctr).to.equal(1n)

    const product = await supplyChain.ProductStock(1)
    expect(product.name).to.equal('Steel coil')
    expect(product.description).to.equal('Batch A')

    const timeline = await supplyChain.ProductTimelines(1)
    expect(timeline.createdByProducerId).to.equal(1n)
    expect(timeline.createdAt).to.be.greaterThan(0n)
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

    // Cannot mark sold before listing
    await expect(supplyChain.connect(seller).markProductSold(1)).to.be.revertedWith('Not listed yet')

    await supplyChain.connect(seller).listForSale(1)
    expect(await supplyChain.showStage(1)).to.equal('For Sale Stage')

    // Second seller cannot hijack an already listed product
    await expect(supplyChain.connect(secondSeller).listForSale(1)).to.be.revertedWith('Already listed')
    await expect(supplyChain.connect(secondSeller).markProductSold(1)).to.be.revertedWith('Wrong seller')

    await supplyChain.connect(seller).markProductSold(1)

    const stage = await supplyChain.showStage(1)
    expect(stage).to.equal('Product Sold')

    const timeline = await supplyChain.ProductTimelines(1)
    expect(timeline.suppliedAt).to.be.greaterThan(0n)
    expect(timeline.processedAt).to.be.greaterThan(0n)
    expect(timeline.distributedAt).to.be.greaterThan(0n)
    expect(timeline.listedAt).to.be.greaterThan(0n)
    expect(timeline.soldAt).to.be.greaterThan(0n)
  })

  it('reverts showStage for out-of-range product IDs', async () => {
    const fixture = await deployFixture()
    await registerDefaultActors(fixture)
    await fixture.supplyChain.connect(fixture.producer).addProduct('Steel coil', 'Batch A')

    await expect(fixture.supplyChain.showStage(0)).to.be.revertedWith('Invalid product id')
    await expect(fixture.supplyChain.showStage(99)).to.be.revertedWith('Invalid product id')
  })

  it('reverts when a non-supplier tries to supply a product', async () => {
    const fixture = await deployFixture()
    await registerDefaultActors(fixture)
    await fixture.supplyChain.connect(fixture.producer).addProduct('Steel coil', 'Batch A')

    await expect(fixture.supplyChain.connect(fixture.other).supplyProduct(1)).to.be.revertedWith('Not supplier')
  })
})
