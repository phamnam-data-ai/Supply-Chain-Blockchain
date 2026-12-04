import { ethers } from 'hardhat'
import * as fs from 'fs'
import * as path from 'path'

async function main() {
  const deploymentsPath = path.join(__dirname, '../../client/src/deployments.json')
  const deployments = JSON.parse(fs.readFileSync(deploymentsPath, 'utf8'))
  const network = await ethers.provider.getNetwork()
  const chainId = network.chainId.toString()
  const contractAddress = deployments?.networks?.[chainId]?.SupplyChain?.address

  if (!contractAddress) {
    throw new Error(`No SupplyChain deployment found for chainId ${chainId}. Run deploy first.`)
  }

  const [owner, supplier, producer, distributor, seller] = await ethers.getSigners()
  const supplyChain = await ethers.getContractAt('SupplyChain', contractAddress)

  console.log('Seeding demo data onto SupplyChain at:', contractAddress)

  const supCount = await supplyChain.supplierCtr()
  if (supCount === 0n) {
    await (await supplyChain.connect(owner).addSupplier(supplier.address, 'Nông trại Arabica Cầu Đất', 'Đà Lạt, Lâm Đồng')).wait()
    await (await supplyChain.connect(owner).addProducer(producer.address, 'Xưởng Rang Xay Tây Nguyên', 'Đà Lạt, Lâm Đồng')).wait()
    await (await supplyChain.connect(owner).addDistributor(distributor.address, 'Logistics Chuỗi Lạnh Việt', 'TP. Hồ Chí Minh')).wait()
    await (await supplyChain.connect(owner).addSeller(seller.address, 'Cửa Hàng Đặc Sản Hoàn Kiếm', 'Hà Nội')).wait()
    console.log('Registered 4 supply chain actors.')
  }

  const prodCount = await supplyChain.productCtr()
  if (prodCount === 0n) {
    const nowSec = Math.floor(Date.now() / 1000)
    const oneYearExpiry = BigInt(nowSec + 365 * 86400)
    const sixMonthsExpiry = BigInt(nowSec + 180 * 86400)
    const twoWeeksExpiry = BigInt(nowSec + 14 * 86400)

    // Batch #1: Full lifecycle completed (Created -> Sold)
    await (
      await supplyChain
        .connect(producer)
        .addProductWithDetails(
          'Cà phê rang xay Arabica Cầu Đất 500g',
          '100% hạt Arabica chín đỏ hái tay, rang mộc Medium, đóng gói túi van 1 chiều',
          'LOT-CF-2026-01',
          oneYearExpiry,
        )
    ).wait()
    await (await supplyChain.connect(supplier).supplyProduct(1)).wait()
    await (await supplyChain.connect(producer).processProduct(1)).wait()
    await (await supplyChain.connect(distributor).distributeProduct(1)).wait()
    await (await supplyChain.connect(seller).listForSale(1)).wait()
    await (await supplyChain.connect(seller).markProductSold(1)).wait()

    // Batch #2: Mid-pipeline (In Transit -> Next Step: Step 3 Distribution)
    await (
      await supplyChain
        .connect(producer)
        .addProductWithDetails(
          'Cà phê Cold Brew Đóng Chai 250ml',
          'Ủ lạnh 18 giờ từ hạt Arabica Cầu Đất, vận chuyển bảo quản mát 4°C',
          'LOT-CB-2026-02',
          sixMonthsExpiry,
        )
    ).wait()
    await (await supplyChain.connect(supplier).supplyProduct(2)).wait()
    await (await supplyChain.connect(producer).processProduct(2)).wait()

    // Batch #3: Emergency On-Chain Recall triggered
    await (
      await supplyChain
        .connect(producer)
        .addProductWithDetails(
          'Sữa Tươi Thanh Trùng Đà Lạt 1L',
          'Sữa bò tươi nguyên chất thanh trùng nhiệt độ thấp, bảo quản 2–6°C',
          'LOT-MK-2026-03',
          twoWeeksExpiry,
        )
    ).wait()
    await (await supplyChain.connect(supplier).supplyProduct(3)).wait()
    await (
      await supplyChain
        .connect(producer)
        .recallProduct(3, 'Phát hiện sự cố nhiệt độ xe lạnh vượt ngưỡng 12°C trong khâu vận chuyển')
    ).wait()

    console.log('Seeded 3 realistic product batches (#1 Sold, #2 In Transit, #3 Recalled).')
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
