// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import {IERC20} from "@openzeppelin/contracts@5.0.2/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts@5.0.2/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts@5.0.2/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts@5.0.2/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts@5.0.2/utils/math/Math.sol";

/// @title VestingContract — Periodic token vesting for Elysium Chain
/// @notice A creator deposits ERC20 tokens for a beneficiary. After an optional cliff the tokens are
///         released in equal portions, one portion per elapsed period. Fee in HYPE goes to feeRecipient.
/// @dev Security model:
///      - Deposited tokens can only leave this contract via `claim` (to the beneficiary, only what has
///        vested) or `revoke` (to the creator, only what has NOT vested, only if the schedule was created
///        revocable). There is no admin/rescue/sweep path.
///      - The contract owner can only change `vestingFee` (capped at MAX_FEE) and `feeRecipient`.
///      - Recorded amount is the balance actually received (fee-on-transfer safe).
///      - Rebasing tokens whose balance can shrink after deposit are NOT supported.
contract VestingContract is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ===== CONSTANTS =====
    /// @notice Hard cap for vestingFee so the owner can never price users out arbitrarily.
    uint256 public constant MAX_FEE = 1 ether;
    /// @notice Upper bound for a schedule's total span (start to last period), ~100 years.
    uint256 public constant MAX_DURATION = 36500 days;
    /// @notice Upper bound for numPeriods; keeps schedules sane and the math overflow-free.
    uint256 public constant MAX_PERIODS = 1000;

    // ===== FEE CONFIG (owner can update) =====
    address public feeRecipient;
    uint256 public vestingFee = 0.001 ether; // 0.001 HYPE default

    // ===== DATA =====
    // NOTE: field order is part of the public ABI (getVesting / vestings). Do not reorder.
    struct Vesting {
        uint256 id;
        address token;
        address beneficiary;
        uint256 totalAmount; // tokens received at creation; reduced to the vested amount on revoke
        uint256 claimedAmount;
        uint256 startTime;
        uint256 cliffDuration; // seconds after startTime before anything can be claimed
        uint256 periodDuration; // seconds per period
        uint256 numPeriods;
        bool revocable;
        bool revoked;
        address creator;
    }

    uint256 public vestingCount;
    mapping(uint256 => Vesting) public vestings;
    /// @dev Ids where the address is the creator OR the beneficiary (listed once if both).
    mapping(address => uint256[]) public userVestings;
    mapping(address => uint256[]) public tokenVestings;

    // ===== EVENTS =====
    event VestingCreated(
        uint256 indexed vestingId,
        address indexed creator,
        address indexed beneficiary,
        address token,
        uint256 amount,
        uint256 startTime,
        uint256 cliffDuration,
        uint256 periodDuration,
        uint256 numPeriods,
        bool revocable
    );
    event Claimed(uint256 indexed vestingId, address indexed beneficiary, address indexed token, uint256 amount);
    event Revoked(
        uint256 indexed vestingId,
        address indexed creator,
        address indexed token,
        uint256 returnedAmount,
        uint256 vestedAmountAtRevoke
    );
    event FeeRecipientUpdated(address indexed newRecipient);
    event VestingFeeUpdated(uint256 newFee);

    constructor(address _feeRecipient) Ownable(msg.sender) {
        require(_feeRecipient != address(0), "Invalid fee recipient");
        feeRecipient = _feeRecipient;
        emit FeeRecipientUpdated(_feeRecipient);
    }

    // ===== OWNER FUNCTIONS (fee config only) =====

    /// @notice Change the address that receives vesting fees. Owner only.
    /// @param _feeRecipient New recipient; must not be the zero address.
    function setFeeRecipient(address _feeRecipient) external onlyOwner {
        require(_feeRecipient != address(0), "Invalid address");
        feeRecipient = _feeRecipient;
        emit FeeRecipientUpdated(_feeRecipient);
    }

    /// @notice Change the HYPE fee charged by `createVesting`. Owner only.
    /// @param _fee New fee in wei; must be <= MAX_FEE.
    function setVestingFee(uint256 _fee) external onlyOwner {
        require(_fee <= MAX_FEE, "Fee above MAX_FEE");
        vestingFee = _fee;
        emit VestingFeeUpdated(_fee);
    }

    // ===== MAIN FUNCTIONS =====

    /// @notice Deposit tokens that vest to `beneficiary` in `numPeriods` equal portions.
    ///         Requires HYPE fee + ERC20 approval.
    /// @dev Nothing is claimable before `startTime + cliffDuration`. After that, one portion
    ///      (totalAmount / numPeriods) vests per full `periodDuration` elapsed since `startTime`, so a
    ///      cliff shorter than one period simply delays the first release, and a longer cliff releases
    ///      the periods accrued so far at once. The last period releases any rounding remainder.
    ///      Any HYPE sent above `vestingFee` is refunded to the caller.
    ///      The stored amount is what the contract actually received.
    /// @param token ERC20 to vest.
    /// @param beneficiary Address that can claim vested tokens.
    /// @param amount Tokens to pull from the caller (the received amount is what gets recorded).
    /// @param startTime Unix time the schedule starts; must not be in the past.
    /// @param cliffDuration Seconds after start before anything is claimable (0 = no cliff).
    /// @param periodDuration Seconds per period; must be > 0.
    /// @param numPeriods Number of equal portions; 1..MAX_PERIODS.
    /// @param revocable Whether the creator may later revoke the unvested part.
    /// @return vestingId The new schedule id.
    function createVesting(
        address token,
        address beneficiary,
        uint256 amount,
        uint256 startTime,
        uint256 cliffDuration,
        uint256 periodDuration,
        uint256 numPeriods,
        bool revocable
    ) external payable nonReentrant returns (uint256 vestingId) {
        uint256 fee = vestingFee;
        require(msg.value >= fee, "Insufficient HYPE fee");
        _validate(token, beneficiary, amount, startTime, cliffDuration, periodDuration, numPeriods);

        uint256 received = _pullTokens(token, amount);

        vestingId = vestingCount++;
        Vesting storage v = vestings[vestingId];
        v.id = vestingId;
        v.token = token;
        v.beneficiary = beneficiary;
        v.totalAmount = received;
        v.startTime = startTime;
        v.cliffDuration = cliffDuration;
        v.periodDuration = periodDuration;
        v.numPeriods = numPeriods;
        v.revocable = revocable;
        v.creator = msg.sender;
        userVestings[msg.sender].push(vestingId);
        if (beneficiary != msg.sender) userVestings[beneficiary].push(vestingId);
        tokenVestings[token].push(vestingId);

        _emitCreated(v);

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

    /// @notice Release every vested but unclaimed portion to the beneficiary. Beneficiary only.
    /// @dev Still works after a revoke: the beneficiary keeps whatever had vested at revoke time.
    /// @param vestingId Schedule to claim from.
    function claim(uint256 vestingId) external nonReentrant {
        Vesting storage v = vestings[vestingId];
        require(vestingId < vestingCount, "Vesting not found");
        require(v.beneficiary == msg.sender, "Not the beneficiary");

        uint256 amount = _vested(v) - v.claimedAmount;
        require(amount > 0, "Nothing to claim");

        v.claimedAmount += amount;
        emit Claimed(vestingId, msg.sender, v.token, amount);
        IERC20(v.token).safeTransfer(msg.sender, amount);
    }

    /// @notice Return the unvested tokens to the creator and stop the schedule. Creator only.
    /// @dev Already-vested tokens stay in the contract for the beneficiary to claim. `totalAmount` is
    ///      reduced to the vested amount so the schedule is frozen and `vestedAmount` stays constant.
    /// @param vestingId Schedule to revoke.
    function revoke(uint256 vestingId) external nonReentrant {
        Vesting storage v = vestings[vestingId];
        require(vestingId < vestingCount, "Vesting not found");
        require(v.creator == msg.sender, "Not the creator");
        require(v.revocable, "Not revocable");
        require(!v.revoked, "Already revoked");

        uint256 vestedNow = _vested(v);
        uint256 unvested = v.totalAmount - vestedNow;
        require(unvested > 0, "Nothing to revoke");

        v.revoked = true;
        v.totalAmount = vestedNow;
        emit Revoked(vestingId, msg.sender, v.token, unvested, vestedNow);
        IERC20(v.token).safeTransfer(msg.sender, unvested);
    }

    // ===== INTERNAL =====

    /// @dev Input checks for createVesting (split out to keep that function under the stack limit).
    function _validate(
        address token,
        address beneficiary,
        uint256 amount,
        uint256 startTime,
        uint256 cliffDuration,
        uint256 periodDuration,
        uint256 numPeriods
    ) internal view {
        require(token != address(0), "Invalid token address");
        require(beneficiary != address(0), "Invalid beneficiary");
        require(amount > 0, "Amount must be > 0");
        require(startTime >= block.timestamp, "Start time in the past");
        require(startTime <= block.timestamp + MAX_DURATION, "Start time too far");
        require(periodDuration > 0, "Period must be > 0");
        require(periodDuration <= MAX_DURATION, "Period too long");
        require(numPeriods > 0 && numPeriods <= MAX_PERIODS, "Invalid number of periods");
        uint256 span = periodDuration * numPeriods; // <= 36500 days * 1000, cannot overflow
        require(span <= MAX_DURATION, "Schedule too long");
        require(cliffDuration <= span, "Cliff exceeds schedule");
    }

    /// @dev Pulls tokens from the caller and returns the balance actually received (fee-on-transfer safe).
    function _pullTokens(address token, uint256 amount) internal returns (uint256 received) {
        IERC20 t = IERC20(token);
        uint256 balanceBefore = t.balanceOf(address(this));
        t.safeTransferFrom(msg.sender, address(this), amount);
        received = t.balanceOf(address(this)) - balanceBefore;
        require(received > 0, "No tokens received");
    }

    /// @dev Emits VestingCreated from storage (avoids pushing ten event args next to createVesting's locals).
    function _emitCreated(Vesting storage v) internal {
        emit VestingCreated(
            v.id,
            v.creator,
            v.beneficiary,
            v.token,
            v.totalAmount,
            v.startTime,
            v.cliffDuration,
            v.periodDuration,
            v.numPeriods,
            v.revocable
        );
    }

    /// @dev Total vested so far (claimed or not). A revoked schedule is frozen at its reduced totalAmount.
    function _vested(Vesting storage v) internal view returns (uint256) {
        if (v.revoked) return v.totalAmount;
        if (block.timestamp < v.startTime + v.cliffDuration) return 0;
        uint256 elapsed = block.timestamp - v.startTime; // cliff passed => startTime <= now
        uint256 periods = elapsed / v.periodDuration;
        if (periods >= v.numPeriods) return v.totalAmount;
        return Math.mulDiv(v.totalAmount, periods, v.numPeriods);
    }

    // ===== VIEW FUNCTIONS =====

    /// @notice Total tokens vested so far (including those already claimed). 0 for an unknown id.
    /// @param vestingId Schedule id.
    function vestedAmount(uint256 vestingId) external view returns (uint256) {
        if (vestingId >= vestingCount) return 0;
        return _vested(vestings[vestingId]);
    }

    /// @notice Tokens the beneficiary can claim right now. 0 for an unknown id.
    /// @param vestingId Schedule id.
    function claimable(uint256 vestingId) external view returns (uint256) {
        if (vestingId >= vestingCount) return 0;
        Vesting storage v = vestings[vestingId];
        return _vested(v) - v.claimedAmount;
    }

    /// @notice Full schedule record (all-zero struct for an id that was never created).
    /// @param vestingId Schedule id.
    function getVesting(uint256 vestingId) external view returns (Vesting memory) {
        return vestings[vestingId];
    }

    /// @notice Ids of schedules the address created or benefits from.
    /// @param user Creator or beneficiary address.
    function getUserVestings(address user) external view returns (uint256[] memory) {
        return userVestings[user];
    }

    /// @notice Ids of schedules that hold the given token.
    /// @param token ERC20 address.
    function getTokenVestings(address token) external view returns (uint256[] memory) {
        return tokenVestings[token];
    }
}
