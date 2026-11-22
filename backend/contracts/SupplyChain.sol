// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

contract SupplyChain {
    address public owner;

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner");
        _;
    }

    enum ROLE {
        NONE,
        SUPPLIER,
        PRODUCER,
        DISTRIBUTOR,
        SELLER
    }

    enum STAGE {
        Created,
        Processing,
        InTransit,
        ForSale,
        Sold
    }

    uint256 public productCtr = 0;
    uint256 public supplierCtr = 0;
    uint256 public producerCtr = 0;
    uint256 public distributorCtr = 0;
    uint256 public sellerCtr = 0;

    struct Product {
        uint256 id;
        string name;
        string description;
        uint256 supplierId;
        uint256 producerId;
        uint256 distributorId;
        uint256 sellerId;
        STAGE stage;
    }

    struct ProductTimeline {
        uint256 createdByProducerId;
        uint256 createdAt;
        uint256 suppliedAt;
        uint256 processedAt;
        uint256 distributedAt;
        uint256 listedAt;
        uint256 soldAt;
    }

    struct Actor {
        address addr;
        uint256 id;
        string name;
        string place;
        ROLE role;
    }

    mapping(uint256 => Product) public ProductStock;
    mapping(uint256 => ProductTimeline) public ProductTimelines;
    mapping(uint256 => Actor) public SUPPLIERS;
    mapping(uint256 => Actor) public PRODUCERS;
    mapping(uint256 => Actor) public DISTRIBUTORS;
    mapping(uint256 => Actor) public SELLERS;

    event ActorAdded(uint256 indexed actorId, ROLE indexed role, address indexed actor, string name, string place);
    event ProductAdded(uint256 indexed productId, string name, uint256 indexed producerId, uint256 timestamp);
    event ProductStageUpdated(uint256 indexed productId, STAGE indexed stage, address indexed actor, uint256 timestamp);

    function addActor(
        address _address,
        string memory _name,
        string memory _place,
        ROLE _role
    ) public onlyOwner {
        require(_address != address(0), "Invalid address");
        require(_role != ROLE.NONE, "Invalid role");
        require(bytes(_name).length > 0 && bytes(_place).length > 0, "Name and place required");

        if (_role == ROLE.SUPPLIER) {
            require(findSupplier(_address) == 0, "Already registered as supplier");
            supplierCtr++;
            SUPPLIERS[supplierCtr] = Actor(_address, supplierCtr, _name, _place, _role);
            emit ActorAdded(supplierCtr, _role, _address, _name, _place);
        } else if (_role == ROLE.PRODUCER) {
            require(findProducer(_address) == 0, "Already registered as producer");
            producerCtr++;
            PRODUCERS[producerCtr] = Actor(_address, producerCtr, _name, _place, _role);
            emit ActorAdded(producerCtr, _role, _address, _name, _place);
        } else if (_role == ROLE.DISTRIBUTOR) {
            require(findDistributor(_address) == 0, "Already registered as distributor");
            distributorCtr++;
            DISTRIBUTORS[distributorCtr] = Actor(_address, distributorCtr, _name, _place, _role);
            emit ActorAdded(distributorCtr, _role, _address, _name, _place);
        } else if (_role == ROLE.SELLER) {
            require(findSeller(_address) == 0, "Already registered as seller");
            sellerCtr++;
            SELLERS[sellerCtr] = Actor(_address, sellerCtr, _name, _place, _role);
            emit ActorAdded(sellerCtr, _role, _address, _name, _place);
        }
    }

    function addSupplier(address _address, string memory _name, string memory _place) public onlyOwner {
        addActor(_address, _name, _place, ROLE.SUPPLIER);
    }

    function addProducer(address _address, string memory _name, string memory _place) public onlyOwner {
        addActor(_address, _name, _place, ROLE.PRODUCER);
    }

    function addDistributor(address _address, string memory _name, string memory _place) public onlyOwner {
        addActor(_address, _name, _place, ROLE.DISTRIBUTOR);
    }

    function addSeller(address _address, string memory _name, string memory _place) public onlyOwner {
        addActor(_address, _name, _place, ROLE.SELLER);
    }

    function addProduct(string memory _name, string memory _description) public {
        require(supplierCtr > 0 && producerCtr > 0 && distributorCtr > 0 && sellerCtr > 0, "All roles required");
        uint256 _producerId = findProducer(msg.sender);
        require(_producerId > 0, "Not producer");
        require(bytes(_name).length > 0, "Product name required");

        productCtr++;
        ProductStock[productCtr] = Product(
            productCtr,
            _name,
            _description,
            0,
            0,
            0,
            0,
            STAGE.Created
        );
        ProductTimelines[productCtr] = ProductTimeline({
            createdByProducerId: _producerId,
            createdAt: block.timestamp,
            suppliedAt: 0,
            processedAt: 0,
            distributedAt: 0,
            listedAt: 0,
            soldAt: 0
        });
        emit ProductAdded(productCtr, _name, _producerId, block.timestamp);
    }

    function supplyProduct(uint256 _productId) public {
        require(_productId > 0 && _productId <= productCtr, "Invalid product id");
        uint256 _id = findSupplier(msg.sender);
        require(_id > 0, "Not supplier");
        require(ProductStock[_productId].stage == STAGE.Created, "Wrong stage");
        ProductStock[_productId].supplierId = _id;
        ProductStock[_productId].stage = STAGE.Processing;
        ProductTimelines[_productId].suppliedAt = block.timestamp;
        emit ProductStageUpdated(_productId, STAGE.Processing, msg.sender, block.timestamp);
    }

    function processProduct(uint256 _productId) public {
        require(_productId > 0 && _productId <= productCtr, "Invalid product id");
        uint256 _id = findProducer(msg.sender);
        require(_id > 0, "Not producer");
        require(ProductStock[_productId].stage == STAGE.Processing, "Wrong stage");
        ProductStock[_productId].producerId = _id;
        ProductStock[_productId].stage = STAGE.InTransit;
        ProductTimelines[_productId].processedAt = block.timestamp;
        emit ProductStageUpdated(_productId, STAGE.InTransit, msg.sender, block.timestamp);
    }

    function distributeProduct(uint256 _productId) public {
        require(_productId > 0 && _productId <= productCtr, "Invalid product id");
        uint256 _id = findDistributor(msg.sender);
        require(_id > 0, "Not distributor");
        require(ProductStock[_productId].stage == STAGE.InTransit, "Wrong stage");
        ProductStock[_productId].distributorId = _id;
        ProductStock[_productId].stage = STAGE.ForSale;
        ProductTimelines[_productId].distributedAt = block.timestamp;
        emit ProductStageUpdated(_productId, STAGE.ForSale, msg.sender, block.timestamp);
    }

    function listForSale(uint256 _productId) public {
        require(_productId > 0 && _productId <= productCtr, "Invalid product id");
        uint256 _id = findSeller(msg.sender);
        require(_id > 0, "Not seller");
        require(ProductStock[_productId].stage == STAGE.ForSale, "Wrong stage");
        require(ProductStock[_productId].sellerId == 0, "Already listed");
        ProductStock[_productId].sellerId = _id;
        ProductTimelines[_productId].listedAt = block.timestamp;
        emit ProductStageUpdated(_productId, STAGE.ForSale, msg.sender, block.timestamp);
    }

    function markProductSold(uint256 _productId) public {
        require(_productId > 0 && _productId <= productCtr, "Invalid product id");
        uint256 _id = findSeller(msg.sender);
        require(_id > 0, "Not seller");
        require(ProductStock[_productId].stage == STAGE.ForSale, "Wrong stage");
        require(ProductStock[_productId].sellerId != 0, "Not listed yet");
        require(_id == ProductStock[_productId].sellerId, "Wrong seller");
        ProductStock[_productId].stage = STAGE.Sold;
        ProductTimelines[_productId].soldAt = block.timestamp;
        emit ProductStageUpdated(_productId, STAGE.Sold, msg.sender, block.timestamp);
    }

    function showStage(uint256 _productId) public view returns (string memory) {
        require(productCtr > 0, "No products");
        require(_productId > 0 && _productId <= productCtr, "Invalid product id");
        STAGE stage = ProductStock[_productId].stage;
        if (stage == STAGE.Created) return "Product Created";
        if (stage == STAGE.Processing) return "Processing Stage";
        if (stage == STAGE.InTransit) return "In Transit Stage";
        if (stage == STAGE.ForSale) {
            if (ProductStock[_productId].sellerId == 0) {
                return "For Sale (Unlisted)";
            }
            return "For Sale Stage";
        }
        return "Product Sold";
    }

    function getActorRoles(address _address)
        public
        view
        returns (bool isOwnerRole, bool isSupplier, bool isProducer, bool isDistributor, bool isSeller)
    {
        return (
            _address == owner,
            findSupplier(_address) > 0,
            findProducer(_address) > 0,
            findDistributor(_address) > 0,
            findSeller(_address) > 0
        );
    }

    function findSupplier(address _address) private view returns (uint256) {
        for (uint256 i = 1; i <= supplierCtr; i++) {
            if (SUPPLIERS[i].addr == _address) return SUPPLIERS[i].id;
        }
        return 0;
    }

    function findProducer(address _address) private view returns (uint256) {
        for (uint256 i = 1; i <= producerCtr; i++) {
            if (PRODUCERS[i].addr == _address) return PRODUCERS[i].id;
        }
        return 0;
    }

    function findDistributor(address _address) private view returns (uint256) {
        for (uint256 i = 1; i <= distributorCtr; i++) {
            if (DISTRIBUTORS[i].addr == _address) return DISTRIBUTORS[i].id;
        }
        return 0;
    }

    function findSeller(address _address) private view returns (uint256) {
        for (uint256 i = 1; i <= sellerCtr; i++) {
            if (SELLERS[i].addr == _address) return SELLERS[i].id;
        }
        return 0;
    }
}
