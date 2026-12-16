const { expect } = require('chai')
const { ethers } = require('hardhat')
const { time } = require('@nomicfoundation/hardhat-network-helpers')

const FEE = ethers.parseEther('0.001')
const DAY = 86400
const DEAD = '0x000000000000000000000000000000000000dEaD'
const E = (n) => ethers.parseEther(String(n))

async function deploy() {
  const [owner, feeRecipient, alice, bob, mallory] = await ethers.getSigners()
  const ElyLock = await ethers.getContractFactory('src/contract/ElyLock.sol:ElyLock')
  const locker = await ElyLock.deploy(feeRecipient.address)
  const token = await (await ethers.getContractFactory('MockToken')).deploy()
  for (const u of [alice, bob, mallory]) {
    await token.transfer(u.address, E(10_000))
    await token.connect(u).approve(await locker.getAddress(), ethers.MaxUint256)
  }
  return { locker, token, owner, feeRecipient, alice, bob, mallory }
}

async function lockAs(locker, token, signer, amount, unlockTime, label = '', value = FEE) {
  const tx = await locker.connect(signer).lock(await token.getAddress(), amount, unlockTime, label, { value })
  const rc = await tx.wait()
  const ev = rc.logs.map((l) => { try { return locker.interface.parseLog(l) } catch { return null } }).find((e) => e && e.name === 'LockCreated')
  return ev.args.lockId
}

describe('ElyLock', function () {
  let c
  beforeEach(async () => { c = await deploy() })

  describe('deployment & config', () => {
    it('sets owner, feeRecipient, default fee and constants', async () => {
      expect(await c.locker.owner()).to.equal(c.owner.address)
      expect(await c.locker.feeRecipient()).to.equal(c.feeRecipient.address)
      expect(await c.locker.lockFee()).to.equal(FEE)
      expect(await c.locker.MAX_FEE()).to.equal(E(1))
      expect(await c.locker.DEAD()).to.equal(DEAD)
      expect(await c.locker.lockCount()).to.equal(0n)
    })
    it('rejects zero fee recipient in constructor', async () => {
      const F = await ethers.getContractFactory('src/contract/ElyLock.sol:ElyLock')
      await expect(F.deploy(ethers.ZeroAddress)).to.be.revertedWith('Invalid fee recipient')
    })
    it('contract cannot receive HYPE directly (nothing can get stuck)', async () => {
      await expect(c.alice.sendTransaction({ to: await c.locker.getAddress(), value: 1n })).to.be.reverted
    })
  })

  describe('happy path', () => {
    it('lock -> warp -> unlock returns tokens to owner', async () => {
      const now = await time.latest()
      const id = await lockAs(c.locker, c.token, c.alice, E(100), now + 30 * DAY, 'Team Tokens')
      expect(id).to.equal(0n)
      expect(await c.locker.lockCount()).to.equal(1n)
      const l = await c.locker.getLock(id)
      expect(l.owner).to.equal(c.alice.address)
      expect(l.token).to.equal(await c.token.getAddress())
      expect(l.amount).to.equal(E(100))
      expect(l.unlockTime).to.equal(BigInt(now + 30 * DAY))
      expect(l.burned).to.equal(false)
      expect(l.withdrawn).to.equal(false)
      expect(l.label).to.equal('Team Tokens')

      await time.increaseTo(now + 30 * DAY)
      await expect(c.locker.connect(c.alice).unlock(id)).to.changeTokenBalances(c.token, [c.alice, c.locker], [E(100), -E(100)])
      expect((await c.locker.getLock(id)).withdrawn).to.equal(true)
    })
    it('emits LockCreated with indexed lockId/owner/token and received amount', async () => {
      const t = (await time.latest()) + DAY
      await expect(c.locker.connect(c.alice).lock(await c.token.getAddress(), E(5), t, 'x', { value: FEE }))
        .to.emit(c.locker, 'LockCreated').withArgs(0n, c.alice.address, await c.token.getAddress(), E(5), t, 'x')
    })
    it('lock ids are sequential from 0', async () => {
      const t = (await time.latest()) + DAY
      expect(await lockAs(c.locker, c.token, c.alice, E(1), t)).to.equal(0n)
      expect(await lockAs(c.locker, c.token, c.bob, E(1), t)).to.equal(1n)
      expect(await lockAs(c.locker, c.token, c.alice, E(1), t)).to.equal(2n)
      expect(await c.locker.lockCount()).to.equal(3n)
    })
  })

  describe('lock input validation', () => {
    it('rejects past/now unlockTime, zero amount, zero token, too-far unlockTime, long label', async () => {
      const tok = await c.token.getAddress()
      const now = await time.latest()
      await expect(c.locker.connect(c.alice).lock(tok, E(1), now, '', { value: FEE })).to.be.revertedWith('Unlock time must be in future')
      await expect(c.locker.connect(c.alice).lock(tok, 0, now + DAY, '', { value: FEE })).to.be.revertedWith('Amount must be > 0')
      await expect(c.locker.connect(c.alice).lock(ethers.ZeroAddress, E(1), now + DAY, '', { value: FEE })).to.be.revertedWith('Invalid token address')
      await expect(c.locker.connect(c.alice).lock(tok, E(1), now + 36501 * DAY, '', { value: FEE })).to.be.revertedWith('Unlock time too far')
      await expect(c.locker.connect(c.alice).lock(tok, E(1), now + DAY, 'a'.repeat(257), { value: FEE })).to.be.revertedWith('Label too long')
    })
    it('accepts unlockTime exactly at the 100-year bound', async () => {
      // next block timestamp = latest + 1
      const next = (await time.latest()) + 1
      await time.setNextBlockTimestamp(next)
      await expect(c.locker.connect(c.alice).lock(await c.token.getAddress(), E(1), next + 36500 * DAY, '', { value: FEE })).to.not.be.reverted
    })
    it('rejects an EOA as token', async () => {
      await expect(c.locker.connect(c.alice).lock(c.bob.address, E(1), (await time.latest()) + DAY, '', { value: FEE })).to.be.reverted
    })
    it('rejects a token that transfers nothing (received == 0)', async () => {
      const z = await (await ethers.getContractFactory('ZeroTransferToken')).deploy()
      await expect(c.locker.lock(await z.getAddress(), E(1), (await time.latest()) + DAY, '', { value: FEE })).to.be.revertedWith('No tokens received')
    })
  })

  describe('unlock rules', () => {
    let id, t
    beforeEach(async () => {
      t = (await time.latest()) + 10 * DAY
      id = await lockAs(c.locker, c.token, c.alice, E(50), t)
    })
    it('reverts before unlockTime', async () => {
      await expect(c.locker.connect(c.alice).unlock(id)).to.be.revertedWith('Tokens still locked')
      await time.increaseTo(t - 2)
      await expect(c.locker.connect(c.alice).unlock(id)).to.be.revertedWith('Tokens still locked')
    })
    it('reverts for non-owner, even after unlockTime', async () => {
      await time.increaseTo(t)
      await expect(c.locker.connect(c.bob).unlock(id)).to.be.revertedWith('Not the lock owner')
    })
    it('reverts on double unlock', async () => {
      await time.increaseTo(t)
      await c.locker.connect(c.alice).unlock(id)
      await expect(c.locker.connect(c.alice).unlock(id)).to.be.revertedWith('Lock already settled')
    })
    it('reverts for a lock id that does not exist', async () => {
      await expect(c.locker.connect(c.alice).unlock(999)).to.be.revertedWith('Not the lock owner')
    })
    it('emits Withdrawn', async () => {
      await time.increaseTo(t)
      await expect(c.locker.connect(c.alice).unlock(id)).to.emit(c.locker, 'Withdrawn').withArgs(id, c.alice.address, await c.token.getAddress(), E(50))
    })
  })

  describe('burn', () => {
    let id, t
    beforeEach(async () => {
      t = (await time.latest()) + 10 * DAY
      id = await lockAs(c.locker, c.token, c.alice, E(70), t)
    })
    it('owner can burn before unlock; tokens go to 0x…dEaD', async () => {
      await expect(c.locker.connect(c.alice).burn(id)).to.changeTokenBalances(c.token, [c.locker, DEAD, c.alice], [-E(70), E(70), 0])
      expect((await c.locker.getLock(id)).burned).to.equal(true)
    })
    it('emits Burned', async () => {
      await expect(c.locker.connect(c.alice).burn(id)).to.emit(c.locker, 'Burned').withArgs(id, c.alice.address, await c.token.getAddress(), E(70))
    })
    it('non-owner cannot burn', async () => {
      await expect(c.locker.connect(c.bob).burn(id)).to.be.revertedWith('Not the lock owner')
      await expect(c.locker.connect(c.owner).burn(id)).to.be.revertedWith('Not the lock owner')
    })
    it('cannot burn after withdraw', async () => {
      await time.increaseTo(t)
      await c.locker.connect(c.alice).unlock(id)
      await expect(c.locker.connect(c.alice).burn(id)).to.be.revertedWith('Lock already settled')
    })
    it('cannot unlock after burn (even after unlockTime), cannot burn twice', async () => {
      await c.locker.connect(c.alice).burn(id)
      await time.increaseTo(t + DAY)
      await expect(c.locker.connect(c.alice).unlock(id)).to.be.revertedWith('Lock already settled')
      await expect(c.locker.connect(c.alice).burn(id)).to.be.revertedWith('Lock already settled')
    })
    it('owner can burn after unlockTime if not yet withdrawn', async () => {
      await time.increaseTo(t + 1)
      await expect(c.locker.connect(c.alice).burn(id)).to.changeTokenBalance(c.token, DEAD, E(70))
    })
  })

  describe('extendLock', () => {
    let id, t
    beforeEach(async () => {
      t = (await time.latest()) + 10 * DAY
      id = await lockAs(c.locker, c.token, c.alice, E(10), t)
    })
    it('owner can push the date later', async () => {
      await expect(c.locker.connect(c.alice).extendLock(id, t + 5 * DAY))
        .to.emit(c.locker, 'LockExtended').withArgs(id, c.alice.address, await c.token.getAddress(), t, t + 5 * DAY)
      expect((await c.locker.getLock(id)).unlockTime).to.equal(BigInt(t + 5 * DAY))
      await time.increaseTo(t + DAY)
      await expect(c.locker.connect(c.alice).unlock(id)).to.be.revertedWith('Tokens still locked')
    })
    it('earlier or equal reverts', async () => {
      await expect(c.locker.connect(c.alice).extendLock(id, t)).to.be.revertedWith('New unlock time must be later')
      await expect(c.locker.connect(c.alice).extendLock(id, t - 1)).to.be.revertedWith('New unlock time must be later')
      await expect(c.locker.connect(c.alice).extendLock(id, 0)).to.be.revertedWith('New unlock time must be later')
    })
    it('non-owner (incl. contract owner) reverts', async () => {
      await expect(c.locker.connect(c.bob).extendLock(id, t + DAY)).to.be.revertedWith('Not the lock owner')
      await expect(c.locker.connect(c.owner).extendLock(id, t + DAY)).to.be.revertedWith('Not the lock owner')
    })
    it('cannot extend beyond 100 years or a settled lock', async () => {
      const now = await time.latest()
      await expect(c.locker.connect(c.alice).extendLock(id, now + 36501 * DAY)).to.be.revertedWith('Unlock time too far')
      await c.locker.connect(c.alice).burn(id)
      await expect(c.locker.connect(c.alice).extendLock(id, t + DAY)).to.be.revertedWith('Lock already settled')
    })
    it('extending an expired (claimable) lock must land in the future', async () => {
      await time.increaseTo(t + 5 * DAY)
      await expect(c.locker.connect(c.alice).extendLock(id, t + DAY)).to.be.revertedWith('Unlock time must be in future')
      const later = (await time.latest()) + 3 * DAY
      await c.locker.connect(c.alice).extendLock(id, later)
      expect(await c.locker.getLockStatus(id)).to.equal('LOCKED')
    })
  })

  describe('fee-on-transfer token', () => {
    it('records the amount actually received, and the owner can withdraw it exactly', async () => {
      const tax = await (await ethers.getContractFactory('FeeOnTransferToken')).deploy()
      const lockerAddr = await c.locker.getAddress()
      await tax.approve(lockerAddr, ethers.MaxUint256)
      const t = (await time.latest()) + DAY
      await expect(c.locker.lock(await tax.getAddress(), E(100), t, '', { value: FEE }))
        .to.emit(c.locker, 'LockCreated').withArgs(0n, c.owner.address, await tax.getAddress(), E(90), t, '')
      expect((await c.locker.getLock(0)).amount).to.equal(E(90))
      expect(await tax.balanceOf(lockerAddr)).to.equal(E(90))

      // a second lock of the same token must not be able to drain the first
      await tax.transfer(c.bob.address, E(1000))
      await tax.connect(c.bob).approve(lockerAddr, ethers.MaxUint256)
      await c.locker.connect(c.bob).lock(await tax.getAddress(), E(50), t, '', { value: FEE })
      expect((await c.locker.getLock(1)).amount).to.equal(E(45))
      await time.increaseTo(t)
      await c.locker.unlock(0)
      await c.locker.connect(c.bob).unlock(1)
      expect(await tax.balanceOf(lockerAddr)).to.equal(0n)
    })
  })

  describe('reentrancy', () => {
    let hook, attacker, lockerAddr
    beforeEach(async () => {
      hook = await (await ethers.getContractFactory('HookToken')).deploy()
      lockerAddr = await c.locker.getAddress()
      attacker = await (await ethers.getContractFactory('ReentrantAttacker')).deploy(lockerAddr, await hook.getAddress())
      await hook.transfer(await attacker.getAddress(), E(1000))
      await attacker.approveLocker(ethers.MaxUint256)
      // honest victim lock of the same token
      await hook.transfer(c.bob.address, E(1000))
      await hook.connect(c.bob).approve(lockerAddr, ethers.MaxUint256)
    })

    it('cannot double-withdraw via re-entering unlock()', async () => {
      const t = (await time.latest()) + DAY
      await c.locker.connect(c.bob).lock(await hook.getAddress(), E(500), t, 'victim', { value: FEE })
      await attacker.doLock(E(100), t, { value: FEE })
      const atkId = 1n
      await attacker.arm(atkId, 1)
      await time.increaseTo(t)
      await attacker.doUnlock(atkId)
      expect(await attacker.reentered()).to.equal(true)
      expect(await attacker.reentrySucceeded()).to.equal(false)
      expect(await attacker.lastError()).to.equal('custom') // ReentrancyGuardReentrantCall
      expect(await hook.balanceOf(await attacker.getAddress())).to.equal(E(1000)) // got back exactly 100
      expect(await hook.balanceOf(lockerAddr)).to.equal(E(500)) // victim untouched
      await c.locker.connect(c.bob).unlock(0)
      expect(await hook.balanceOf(lockerAddr)).to.equal(0n)
    })

    it('cannot re-enter burn() from unlock() callback', async () => {
      const t = (await time.latest()) + DAY
      await attacker.doLock(E(100), t, { value: FEE })
      await attacker.arm(0n, 2)
      await time.increaseTo(t)
      await attacker.doUnlock(0n)
      expect(await attacker.reentrySucceeded()).to.equal(false)
      expect(await hook.balanceOf(DEAD)).to.equal(0n)
    })

    it('cannot re-enter lock() while tokens are being pulled', async () => {
      const t = (await time.latest()) + DAY
      await attacker.arm(0n, 3)
      await attacker.doLock(E(100), t, { value: FEE })
      expect(await attacker.reentered()).to.equal(true)
      expect(await attacker.reentrySucceeded()).to.equal(false)
      expect(await c.locker.lockCount()).to.equal(1n)
      expect((await c.locker.getLock(0)).amount).to.equal(E(100))
    })
  })

  describe('fees', () => {
    it('exact fee: feeRecipient receives it, no refund', async () => {
      const t = (await time.latest()) + DAY
      await expect(c.locker.connect(c.alice).lock(await c.token.getAddress(), E(1), t, '', { value: FEE }))
        .to.changeEtherBalances([c.feeRecipient, c.locker], [FEE, 0])
    })
    it('excess is refunded to the sender', async () => {
      const t = (await time.latest()) + DAY
      const sent = E(0.5)
      await expect(c.locker.connect(c.alice).lock(await c.token.getAddress(), E(1), t, '', { value: sent }))
        .to.changeEtherBalances([c.alice, c.feeRecipient, c.locker], [-FEE, FEE, 0], { includeFee: false })
    })
    it('insufficient fee reverts', async () => {
      const t = (await time.latest()) + DAY
      await expect(c.locker.connect(c.alice).lock(await c.token.getAddress(), E(1), t, '', { value: FEE - 1n })).to.be.revertedWith('Insufficient HYPE fee')
      await expect(c.locker.connect(c.alice).lock(await c.token.getAddress(), E(1), t, '')).to.be.revertedWith('Insufficient HYPE fee')
    })
    it('setLockFee: owner only, capped at MAX_FEE, emits', async () => {
      await expect(c.locker.connect(c.alice).setLockFee(1)).to.be.revertedWithCustomError(c.locker, 'OwnableUnauthorizedAccount')
      await expect(c.locker.setLockFee(E(1) + 1n)).to.be.revertedWith('Fee above MAX_FEE')
      await expect(c.locker.setLockFee(E(1))).to.emit(c.locker, 'LockFeeUpdated').withArgs(E(1))
      expect(await c.locker.lockFee()).to.equal(E(1))
    })
    it('zero fee: no HYPE needed, any HYPE sent is refunded', async () => {
      await c.locker.setLockFee(0)
      const t = (await time.latest()) + DAY
      await expect(c.locker.connect(c.alice).lock(await c.token.getAddress(), E(1), t, '')).to.not.be.reverted
      await expect(c.locker.connect(c.alice).lock(await c.token.getAddress(), E(1), t, '', { value: 123n }))
        .to.changeEtherBalances([c.alice, c.feeRecipient], [0, 0], { includeFee: false })
    })
    it('setFeeRecipient: owner only, rejects zero, new recipient gets fees', async () => {
      await expect(c.locker.connect(c.alice).setFeeRecipient(c.alice.address)).to.be.revertedWithCustomError(c.locker, 'OwnableUnauthorizedAccount')
      await expect(c.locker.setFeeRecipient(ethers.ZeroAddress)).to.be.revertedWith('Invalid address')
      await expect(c.locker.setFeeRecipient(c.bob.address)).to.emit(c.locker, 'FeeRecipientUpdated').withArgs(c.bob.address)
      const t = (await time.latest()) + DAY
      await expect(c.locker.connect(c.alice).lock(await c.token.getAddress(), E(1), t, '', { value: FEE })).to.changeEtherBalance(c.bob, FEE)
    })
    it('fee recipient that rejects HYPE makes lock revert (no silent loss)', async () => {
      const rej = await (await ethers.getContractFactory('RejectEther')).deploy()
      await c.locker.setFeeRecipient(await rej.getAddress())
      const t = (await time.latest()) + DAY
      await expect(c.locker.connect(c.alice).lock(await c.token.getAddress(), E(1), t, '', { value: FEE })).to.be.revertedWith('Fee transfer failed')
    })
  })

  describe('contract owner has no path to locked tokens', () => {
    it('owner cannot unlock, burn, or extend; no sweep function exists in the ABI', async () => {
      const t = (await time.latest()) + DAY
      const id = await lockAs(c.locker, c.token, c.alice, E(100), t)
      await time.increaseTo(t + 1)
      await expect(c.locker.connect(c.owner).unlock(id)).to.be.revertedWith('Not the lock owner')
      await expect(c.locker.connect(c.owner).burn(id)).to.be.revertedWith('Not the lock owner')
      await expect(c.locker.connect(c.owner).extendLock(id, t + 10 * DAY)).to.be.revertedWith('Not the lock owner')

      // ABI review: every state-changing function and who can call it.
      const writes = c.locker.interface.fragments
        .filter((f) => f.type === 'function' && !['view', 'pure'].includes(f.stateMutability))
        .map((f) => f.name).sort()
      expect(writes).to.deep.equal(['burn', 'extendLock', 'lock', 'renounceOwnership', 'setFeeRecipient', 'setLockFee', 'transferOwnership', 'unlock'])

      // even after ownership moves, the new owner has the same (zero) power over funds
      await c.locker.transferOwnership(c.mallory.address)
      await expect(c.locker.connect(c.mallory).unlock(id)).to.be.revertedWith('Not the lock owner')
      await expect(c.locker.connect(c.mallory).burn(id)).to.be.revertedWith('Not the lock owner')
      expect(await c.token.balanceOf(await c.locker.getAddress())).to.equal(E(100))
      await c.locker.connect(c.alice).unlock(id)
    })
  })

  describe('views', () => {
    it('getUserLocks / getTokenLocks / getLockStatus across all states', async () => {
      const tok2 = await (await ethers.getContractFactory('MockToken')).deploy()
      await tok2.transfer(c.bob.address, E(100))
      await tok2.connect(c.bob).approve(await c.locker.getAddress(), ethers.MaxUint256)
      const now = await time.latest()
      const a = await lockAs(c.locker, c.token, c.alice, E(1), now + 10 * DAY) // 0 -> stays LOCKED
      const b = await lockAs(c.locker, c.token, c.alice, E(1), now + 2 * DAY)  // 1 -> CLAIMABLE
      const d = await lockAs(c.locker, c.token, c.bob, E(1), now + 2 * DAY)    // 2 -> UNLOCKED
      const e = await lockAs(c.locker, tok2, c.bob, E(1), now + 10 * DAY)      // 3 -> BURNED

      expect(await c.locker.getUserLocks(c.alice.address)).to.deep.equal([a, b])
      expect(await c.locker.getUserLocks(c.bob.address)).to.deep.equal([d, e])
      expect(await c.locker.getUserLocks(c.mallory.address)).to.deep.equal([])
      expect(await c.locker.getTokenLocks(await c.token.getAddress())).to.deep.equal([a, b, d])
      expect(await c.locker.getTokenLocks(await tok2.getAddress())).to.deep.equal([e])
      expect(await c.locker.userLocks(c.alice.address, 1)).to.equal(b)
      expect(await c.locker.tokenLocks(await tok2.getAddress(), 0)).to.equal(e)

      for (const id of [a, b, d, e]) expect(await c.locker.getLockStatus(id)).to.equal('LOCKED')
      await time.increaseTo(now + 2 * DAY)
      await c.locker.connect(c.bob).unlock(d)
      await c.locker.connect(c.bob).burn(e)
      expect(await c.locker.getLockStatus(a)).to.equal('LOCKED')
      expect(await c.locker.getLockStatus(b)).to.equal('CLAIMABLE')
      expect(await c.locker.getLockStatus(d)).to.equal('UNLOCKED')
      expect(await c.locker.getLockStatus(e)).to.equal('BURNED')
      expect(await c.locker.getLockStatus(4)).to.equal('NOT_FOUND')
      expect(await c.locker.lockCount()).to.equal(4n)

      // public struct getter keeps the original field order
      const raw = await c.locker.locks(a)
      expect(raw[0]).to.equal(c.alice.address)
      expect(raw[2]).to.equal(E(1))
    })
    it('getLock for a missing id returns an empty struct (does not revert) — frontend relies on this', async () => {
      const l = await c.locker.getLock(42)
      expect(l.owner).to.equal(ethers.ZeroAddress)
      expect(l.amount).to.equal(0n)
    })
  })
})
