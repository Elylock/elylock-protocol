// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

interface IElyLock {
    function lock(address token, uint256 amount, uint256 unlockTime, string calldata label)
        external
        payable
        returns (uint256);
    function unlock(uint256 lockId) external;
    function burn(uint256 lockId) external;
}

/// Plain ERC20 for happy-path tests.
contract MockToken is ERC20 {
    constructor() ERC20("Mock", "MOCK") {
        _mint(msg.sender, 1_000_000 ether);
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// Takes a 10% fee on every transfer (burned), like many meme tokens.
contract FeeOnTransferToken is ERC20 {
    constructor() ERC20("Taxed", "TAX") {
        _mint(msg.sender, 1_000_000 ether);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 fee = value / 10;
            super._update(from, address(0), fee);
            super._update(from, to, value - fee);
        } else {
            super._update(from, to, value);
        }
    }
}

/// Transfers succeed but move nothing (received == 0).
contract ZeroTransferToken is ERC20 {
    constructor() ERC20("Zero", "ZERO") {
        _mint(msg.sender, 1_000_000 ether);
    }

    function transferFrom(address, address, uint256) public pure override returns (bool) {
        return true;
    }
}

/// Calls a hook on the recipient after every transfer (ERC777-style), enabling reentrancy attempts.
contract HookToken is ERC20 {
    constructor() ERC20("Hook", "HOOK") {
        _mint(msg.sender, 1_000_000 ether);
    }

    function _update(address from, address to, uint256 value) internal override {
        super._update(from, to, value);
        if (to.code.length > 0 && from != address(0)) {
            try IHookReceiver(to).onTokenReceived(from, value) {} catch {}
        }
        if (from.code.length > 0 && to != address(0)) {
            try IHookReceiver(from).onTokenSent(to, value) {} catch {}
        }
    }
}

interface IHookReceiver {
    function onTokenReceived(address from, uint256 value) external;
    function onTokenSent(address to, uint256 value) external;
}

/// Lock owner that tries to re-enter ElyLock from inside the token transfer callback.
/// Mode 1: re-enter unlock() on receive. Mode 2: re-enter burn() on receive. Mode 3: re-enter lock().
contract ReentrantAttacker is IHookReceiver {
    IElyLock public immutable locker;
    address public immutable token;
    uint256 public targetId;
    uint8 public mode;
    bool public reentered;
    bool public reentrySucceeded;
    string public lastError;

    constructor(IElyLock _locker, address _token) {
        locker = _locker;
        token = _token;
    }

    function approveLocker(uint256 amount) external {
        ERC20(token).approve(address(locker), amount);
    }

    function doLock(uint256 amount, uint256 unlockTime) external payable returns (uint256 id) {
        id = locker.lock{value: msg.value}(token, amount, unlockTime, "attacker");
    }

    function arm(uint256 id, uint8 _mode) external {
        targetId = id;
        mode = _mode;
    }

    function doUnlock(uint256 id) external {
        locker.unlock(id);
    }

    function doBurn(uint256 id) external {
        locker.burn(id);
    }

    function onTokenReceived(address, uint256) external {
        if (msg.sender != token || mode == 0 || reentered) return;
        reentered = true;
        if (mode == 1) {
            try locker.unlock(targetId) {
                reentrySucceeded = true;
            } catch Error(string memory e) {
                lastError = e;
            } catch (bytes memory) {
                lastError = "custom";
            }
        } else if (mode == 2) {
            try locker.burn(targetId) {
                reentrySucceeded = true;
            } catch Error(string memory e) {
                lastError = e;
            } catch (bytes memory) {
                lastError = "custom";
            }
        }
    }

    function onTokenSent(address, uint256) external {
        // Mode 3: re-enter lock() while ElyLock is pulling our tokens.
        if (msg.sender != token || mode != 3 || reentered) return;
        reentered = true;
        try locker.lock{value: 0}(token, 1 ether, block.timestamp + 1 days, "reenter") {
            reentrySucceeded = true;
        } catch Error(string memory e) {
            lastError = e;
        } catch (bytes memory) {
            lastError = "custom";
        }
    }

    receive() external payable {}
}

/// Rejects any HYPE sent to it (to test fee/refund failure paths).
contract RejectEther {
    receive() external payable {
        revert("no ether");
    }
}
