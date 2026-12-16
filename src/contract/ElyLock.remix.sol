// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import {IERC20} from "@openzeppelin/contracts@5.0.2/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts@5.0.2/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts@5.0.2/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts@5.0.2/utils/ReentrancyGuard.sol";

/// @title ElyLock — Token Locker for Elysium Chain
/// @notice Lock or burn ERC20 tokens. Fee in HYPE goes to feeRecipient.
/// @dev Security model:
///      - Locked tokens can only leave this contract via `unlock` (lock owner, after unlockTime)
///        or `burn` (lock owner, any time, to 0x…dEaD). There is no admin/rescue/sweep path.
///      - The contract owner can only change `lockFee` (capped at MAX_FEE) and `feeRecipient`.
///      - Recorded amount is the balance actually received (fee-on-transfer safe).
///      - Rebasing tokens whose balance can shrink after deposit are NOT supported.
contract ElyLock is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ===== CONSTANTS =====
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    /// @notice Hard cap for lockFee so the owner can never price users out arbitrarily.
    uint256 public constant MAX_FEE = 1 ether;
    /// @notice Upper bound for an unlock date (~100 years), guards against typo'd timestamps.
    uint256 public constant MAX_LOCK_DURATION = 36500 days;
    /// @notice Max label length in bytes.
    uint256 public constant MAX_LABEL_LENGTH = 256;

    // ===== FEE CONFIG (owner can update) =====
    address public feeRecipient;
    uint256 public lockFee = 0.001 ether; // 0.001 HYPE default

    // ===== DATA =====
    // NOTE: field order is part of the public ABI (getLock / locks). Do not reorder.
    struct Lock {
        address owner;
        address token;
        uint256 amount;
        uint256 unlockTime;
        bool burned;
        bool withdrawn;
        string label; // optional label e.g. "Team Tokens"
    }

    uint256 public lockCount;
    mapping(uint256 => Lock) public locks;
    mapping(address => uint256[]) public userLocks;
    mapping(address => uint256[]) public tokenLocks;

    // ===== EVENTS =====
    event LockCreated(
        uint256 indexed lockId,
        address indexed owner,
        address indexed token,
        uint256 amount,
        uint256 unlockTime,
        string label
    );
    event Withdrawn(uint256 indexed lockId, address indexed owner, address indexed token, uint256 amount);
    event Burned(uint256 indexed lockId, address indexed owner, address indexed token, uint256 amount);
    event LockExtended(
        uint256 indexed lockId,
        address indexed owner,
        address indexed token,
        uint256 oldUnlockTime,
        uint256 newUnlockTime
    );
    event FeeRecipientUpdated(address indexed newRecipient);
    event LockFeeUpdated(uint256 newFee);

    constructor(address _feeRecipient) Ownable(msg.sender) {
        require(_feeRecipient != address(0), "Invalid fee recipient");
        feeRecipient = _feeRecipient;
        emit FeeRecipientUpdated(_feeRecipient);
    }

    // ===== OWNER FUNCTIONS (fee config only) =====
    function setFeeRecipient(address _feeRecipient) external onlyOwner {
        require(_feeRecipient != address(0), "Invalid address");
        feeRecipient = _feeRecipient;
        emit FeeRecipientUpdated(_feeRecipient);
    }

    function setLockFee(uint256 _fee) external onlyOwner {
        require(_fee <= MAX_FEE, "Fee above MAX_FEE");
        lockFee = _fee;
        emit LockFeeUpdated(_fee);
    }

    // ===== MAIN FUNCTIONS =====

    /// @notice Lock tokens until unlockTime. Requires HYPE fee + ERC20 approval.
    /// @dev Any HYPE sent above `lockFee` is refunded to the caller.
    ///      The stored amount is what the contract actually received.
    function lock(
        address token,
        uint256 amount,
        uint256 unlockTime,
        string calldata label
    ) external payable nonReentrant returns (uint256 lockId) {
        uint256 fee = lockFee;
        require(msg.value >= fee, "Insufficient HYPE fee");
        require(token != address(0), "Invalid token address");
        require(amount > 0, "Amount must be > 0");
        require(unlockTime > block.timestamp, "Unlock time must be in future");
        require(unlockTime <= block.timestamp + MAX_LOCK_DURATION, "Unlock time too far");
        require(bytes(label).length <= MAX_LABEL_LENGTH, "Label too long");

        // Pull tokens and record the real balance delta (fee-on-transfer safe).
        IERC20 t = IERC20(token);
        uint256 balanceBefore = t.balanceOf(address(this));
        t.safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = t.balanceOf(address(this)) - balanceBefore;
        require(received > 0, "No tokens received");

        lockId = lockCount++;
        locks[lockId] = Lock({
            owner: msg.sender,
            token: token,
            amount: received,
            unlockTime: unlockTime,
            burned: false,
            withdrawn: false,
            label: label
        });
        userLocks[msg.sender].push(lockId);
        tokenLocks[token].push(lockId);

        emit LockCreated(lockId, msg.sender, token, received, unlockTime, label);

        // HYPE interactions last.
        if (fee > 0) {
            (bool sent, ) = feeRecipient.call{value: fee}("");
            require(sent, "Fee transfer failed");
        }
        uint256 excess = msg.value - fee;
        if (excess > 0) {
            (bool refunded, ) = msg.sender.call{value: excess}("");
            require(refunded, "Refund failed");
        }
    }

    /// @notice Withdraw tokens after unlock time. Lock owner only.
    function unlock(uint256 lockId) external nonReentrant {
        Lock storage l = locks[lockId];
        require(l.owner == msg.sender, "Not the lock owner");
        require(!l.burned && !l.withdrawn, "Lock already settled");
        require(block.timestamp >= l.unlockTime, "Tokens still locked");

        l.withdrawn = true;
        emit Withdrawn(lockId, msg.sender, l.token, l.amount);
        IERC20(l.token).safeTransfer(msg.sender, l.amount);
    }

    /// @notice Permanently burn locked tokens (send to dead address). Lock owner only, any time.
    function burn(uint256 lockId) external nonReentrant {
        Lock storage l = locks[lockId];
        require(l.owner == msg.sender, "Not the lock owner");
        require(!l.burned && !l.withdrawn, "Lock already settled");

        l.burned = true;
        emit Burned(lockId, msg.sender, l.token, l.amount);
        IERC20(l.token).safeTransfer(DEAD, l.amount);
    }

    /// @notice Push the unlock date later. Can never move it earlier. Lock owner only.
    function extendLock(uint256 lockId, uint256 newUnlockTime) external {
        Lock storage l = locks[lockId];
        require(l.owner == msg.sender, "Not the lock owner");
        require(!l.burned && !l.withdrawn, "Lock already settled");
        require(newUnlockTime > l.unlockTime, "New unlock time must be later");
        require(newUnlockTime > block.timestamp, "Unlock time must be in future");
        require(newUnlockTime <= block.timestamp + MAX_LOCK_DURATION, "Unlock time too far");

        uint256 oldUnlockTime = l.unlockTime;
        l.unlockTime = newUnlockTime;
        emit LockExtended(lockId, msg.sender, l.token, oldUnlockTime, newUnlockTime);
    }

    // ===== VIEW FUNCTIONS =====
    function getLock(uint256 lockId) external view returns (Lock memory) {
        return locks[lockId];
    }

    function getUserLocks(address user) external view returns (uint256[] memory) {
        return userLocks[user];
    }

    function getTokenLocks(address token) external view returns (uint256[] memory) {
        return tokenLocks[token];
    }

    /// @return "LOCKED" | "CLAIMABLE" | "UNLOCKED" | "BURNED", or "NOT_FOUND" for an id that was never created.
    function getLockStatus(uint256 lockId) external view returns (string memory) {
        if (lockId >= lockCount) return "NOT_FOUND";
        Lock storage l = locks[lockId];
        if (l.burned) return "BURNED";
        if (l.withdrawn) return "UNLOCKED";
        if (block.timestamp >= l.unlockTime) return "CLAIMABLE";
        return "LOCKED";
    }
}
