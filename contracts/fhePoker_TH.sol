pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract TexasHoldemPokerFHE is SepoliaConfig {
    using FHE for euint32;
    using FHE for ebool;

    address public owner;
    mapping(address => bool) public isProvider;
    mapping(address => uint256) public lastSubmissionTime;
    mapping(address => uint256) public lastDecryptionRequestTime;
    uint256 public cooldownSeconds;
    bool public paused;
    uint256 public currentBatchId;
    bool public batchOpen;

    struct PlayerHand {
        euint32 card1;
        euint32 card2;
    }
    mapping(uint256 => mapping(address => PlayerHand)) public encryptedHands;
    mapping(uint256 => euint32[5]) public encryptedCommunityCards;
    mapping(uint256 => address[]) public batchPlayers;

    struct DecryptionContext {
        uint256 batchId;
        bytes32 stateHash;
        bool processed;
    }
    mapping(uint256 => DecryptionContext) public decryptionContexts;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event CooldownSecondsSet(uint256 oldCooldownSeconds, uint256 newCooldownSeconds);
    event ContractPaused();
    event ContractUnpaused();
    event BatchOpened(uint256 indexed batchId);
    event BatchClosed(uint256 indexed batchId);
    event PlayerHandSubmitted(uint256 indexed batchId, address indexed player);
    event CommunityCardsSubmitted(uint256 indexed batchId);
    event DecryptionRequested(uint256 indexed requestId, uint256 indexed batchId, bytes32 stateHash);
    event DecryptionCompleted(uint256 indexed requestId, uint256 indexed batchId, uint256[] playerHandValues, uint256[] communityCardValues);
    event DecryptionFailed(uint256 indexed requestId, string reason);

    error NotOwner();
    error NotProvider();
    error Paused();
    error CooldownActive();
    error BatchNotOpen();
    error BatchClosedOrDoesNotExist();
    error InvalidBatchState();
    error ReplayAttempt();
    error StateMismatch();
    error DecryptionFailedError(string reason);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!isProvider[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    modifier respectCooldown(address _address, uint256 _lastTimeStorage) {
        uint256 lastTime = _lastTimeStorage;
        if (block.timestamp < lastTime + cooldownSeconds) {
            revert CooldownActive();
        }
        _;
    }

    constructor() {
        owner = msg.sender;
        isProvider[owner] = true;
        cooldownSeconds = 30; // Default cooldown
        emit ProviderAdded(owner);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        address previousOwner = owner;
        owner = newOwner;
        emit OwnershipTransferred(previousOwner, newOwner);
    }

    function addProvider(address provider) external onlyOwner {
        if (!isProvider[provider]) {
            isProvider[provider] = true;
            emit ProviderAdded(provider);
        }
    }

    function removeProvider(address provider) external onlyOwner {
        if (isProvider[provider]) {
            isProvider[provider] = false;
            emit ProviderRemoved(provider);
        }
    }

    function setCooldownSeconds(uint256 newCooldownSeconds) external onlyOwner {
        uint256 oldCooldownSeconds = cooldownSeconds;
        cooldownSeconds = newCooldownSeconds;
        emit CooldownSecondsSet(oldCooldownSeconds, newCooldownSeconds);
    }

    function pause() external onlyOwner whenNotPaused {
        paused = true;
        emit ContractPaused();
    }

    function unpause() external onlyOwner {
        if (!paused) revert Paused(); // Cannot unpause if not paused
        paused = false;
        emit ContractUnpaused();
    }

    function openBatch() external onlyProvider whenNotPaused {
        if (batchOpen) revert InvalidBatchState(); // A batch is already open
        currentBatchId++;
        batchOpen = true;
        emit BatchOpened(currentBatchId);
    }

    function closeBatch() external onlyProvider whenNotPaused {
        if (!batchOpen) revert BatchNotOpen(); // No batch is currently open
        batchOpen = false;
        emit BatchClosed(currentBatchId);
    }

    function submitPlayerHand(
        uint256 batchId,
        euint32 card1,
        euint32 card2
    ) external whenNotPaused respectCooldown(msg.sender, lastSubmissionTime[msg.sender]) {
        if (!batchOpen || currentBatchId != batchId) revert BatchNotOpen(); // Batch must be open and match current batch

        _initIfNeeded(card1);
        _initIfNeeded(card2);

        encryptedHands[batchId][msg.sender] = PlayerHand(card1, card2);
        if (!_isPlayerInBatch(batchId, msg.sender)) {
            batchPlayers[batchId].push(msg.sender);
        }
        lastSubmissionTime[msg.sender] = block.timestamp;
        emit PlayerHandSubmitted(batchId, msg.sender);
    }

    function submitCommunityCards(
        uint256 batchId,
        euint32 c1,
        euint32 c2,
        euint32 c3,
        euint32 c4,
        euint32 c5
    ) external onlyProvider whenNotPaused {
        if (!batchOpen || currentBatchId != batchId) revert BatchNotOpen(); // Batch must be open and match current batch

        _initIfNeeded(c1);
        _initIfNeeded(c2);
        _initIfNeeded(c3);
        _initIfNeeded(c4);
        _initIfNeeded(c5);

        encryptedCommunityCards[batchId] = [c1, c2, c3, c4, c5];
        lastSubmissionTime[msg.sender] = block.timestamp; // Provider also subject to cooldown
        emit CommunityCardsSubmitted(batchId);
    }

    function requestShowdown(uint256 batchId) external whenNotPaused respectCooldown(msg.sender, lastDecryptionRequestTime[msg.sender]) {
        if (batchOpen || batchPlayers[batchId].length == 0) revert BatchClosedOrDoesNotExist(); // Batch must be closed and have players

        euint32[5] memory communityCards = encryptedCommunityCards[batchId];
        _requireInitialized(communityCards[0]);
        _requireInitialized(communityCards[1]);
        _requireInitialized(communityCards[2]);
        _requireInitialized(communityCards[3]);
        _requireInitialized(communityCards[4]);

        bytes32[] memory cts = new bytes32[](7); // 2 player cards + 5 community cards
        cts[0] = encryptedHands[batchId][msg.sender].card1.toBytes32();
        cts[1] = encryptedHands[batchId][msg.sender].card2.toBytes32();
        cts[2] = communityCards[0].toBytes32();
        cts[3] = communityCards[1].toBytes32();
        cts[4] = communityCards[2].toBytes32();
        cts[5] = communityCards[3].toBytes32();
        cts[6] = communityCards[4].toBytes32();

        bytes32 stateHash = _hashCiphertexts(cts);
        uint256 requestId = FHE.requestDecryption(cts, this.myCallback.selector);
        decryptionContexts[requestId] = DecryptionContext(batchId, stateHash, false);
        lastDecryptionRequestTime[msg.sender] = block.timestamp;
        emit DecryptionRequested(requestId, batchId, stateHash);
    }

    function myCallback(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        if (decryptionContexts[requestId].processed) {
            emit DecryptionFailed(requestId, "ReplayAttempt");
            revert ReplayAttempt();
        }

        uint256 batchId = decryptionContexts[requestId].batchId;
        euint32[5] memory communityCards = encryptedCommunityCards[batchId];
        _requireInitialized(communityCards[0]);
        _requireInitialized(communityCards[1]);
        _requireInitialized(communityCards[2]);
        _requireInitialized(communityCards[3]);
        _requireInitialized(communityCards[4]);


        bytes32[] memory currentCts = new bytes32[](7); // 2 player cards + 5 community cards
        currentCts[0] = encryptedHands[batchId][msg.sender].card1.toBytes32();
        currentCts[1] = encryptedHands[batchId][msg.sender].card2.toBytes32();
        currentCts[2] = communityCards[0].toBytes32();
        currentCts[3] = communityCards[1].toBytes32();
        currentCts[4] = communityCards[2].toBytes32();
        currentCts[5] = communityCards[3].toBytes32();
        currentCts[6] = communityCards[4].toBytes32();

        bytes32 currentStateHash = _hashCiphertexts(currentCts);
        if (currentStateHash != decryptionContexts[requestId].stateHash) {
            emit DecryptionFailed(requestId, "StateMismatch");
            revert StateMismatch();
        }

        try FHE.checkSignatures(requestId, cleartexts, proof) {
            uint256[] memory values = new uint256[](7);
            assembly {
                values[0] := mload(add(cleartexts, 0x20))
                values[1] := mload(add(cleartexts, 0x40))
                values[2] := mload(add(cleartexts, 0x60))
                values[3] := mload(add(cleartexts, 0x80))
                values[4] := mload(add(cleartexts, 0xA0))
                values[5] := mload(add(cleartexts, 0xC0))
                values[6] := mload(add(cleartexts, 0xE0))
            }

            uint256[] memory playerHandValues = new uint256[](2);
            playerHandValues[0] = values[0];
            playerHandValues[1] = values[1];

            uint256[] memory communityCardValues = new uint256[](5);
            communityCardValues[0] = values[2];
            communityCardValues[1] = values[3];
            communityCardValues[2] = values[4];
            communityCardValues[3] = values[5];
            communityCardValues[4] = values[6];

            decryptionContexts[requestId].processed = true;
            emit DecryptionCompleted(requestId, batchId, playerHandValues, communityCardValues);
        } catch Error(string memory reason) {
            emit DecryptionFailed(requestId, reason);
            revert DecryptionFailedError(reason);
        } catch (bytes memory lowLevelData) {
            emit DecryptionFailed(requestId, "UnknownError");
            revert DecryptionFailedError("UnknownError");
        }
    }

    function _hashCiphertexts(bytes32[] memory cts) internal pure returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function _initIfNeeded(euint32 v) internal {
        if (!v.isInitialized()) {
            v.asEuint32();
        }
    }

    function _requireInitialized(euint32 v) internal pure {
        if (!v.isInitialized()) revert("FHEVarNotInitialized");
    }

    function _isPlayerInBatch(uint256 batchId, address player) internal view returns (bool) {
        address[] memory players = batchPlayers[batchId];
        for (uint i = 0; i < players.length; i++) {
            if (players[i] == player) {
                return true;
            }
        }
        return false;
    }
}