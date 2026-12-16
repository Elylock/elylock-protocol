const { expect } = require('chai')
const { ethers } = require('hardhat')
const { time, loadFixture } = require('@nomicfoundation/hardhat-network-helpers')
const { pathToFileURL } = require('url')
const path = require('path')

const FEE = ethers.parseEther('0.001')
const TOTAL = 1000n

async function deployFixture() {
  const [owner, feeRecipient, creator, ben, other] = await ethers.getSigners()
  const Vesting = await ethers.getContractFactory('VestingContract')
  const vesting = await Vesting.deploy(feeRecipient.address)
  const token = await (await ethers.getContractFactory('MockERC20')).deploy('Mock', 'MCK', 18)
  await token.mint(creator.address, 10n ** 30n)
  await token.connect(creator).approve(await vesting.getAddress(), ethers.MaxUint256)
  const probe = await (await ethers.getContractFactory('TimeProbe')).deploy()
  return { vesting, token, probe, owner, feeRecipient, creator, ben, other }
}

describe('VestingContract', function () {
  let c // fixture bag
  beforeEach(async () => { c = await loadFixture(deployFixture) })

  /** Create a schedule; defaults: 1000 tokens, start = now+100, cliff 150, 4 periods x 100s, revocable. */
  async function create(o = {}) {
    const now = await time.latest()
    const p = {
      token: o.token ?? c.token, beneficiary: o.beneficiary ?? c.ben.address, amount: o.amount ?? TOTAL,
      start: o.start ?? now + 100, cliff: o.cliff ?? 150, period: o.period ?? 100, n: o.n ?? 4,
      revocable: o.revocable ?? true, fee: o.fee ?? FEE, from: o.from ?? c.creator,
    }
    const tokenAddr = typeof p.token === 'string' ? p.token : await p.token.getAddress()
    const tx = await c.vesting.connect(p.from).createVesting(tokenAddr, p.beneficiary, p.amount, p.start, p.cliff, p.period, p.n, p.revocable, { value: p.fee })
    await tx.wait()
    const id = (await c.vesting.vestingCount()) - 1n
    return { id, S: BigInt(p.start), tx }
  }
  const at = (T) => time.increaseTo(T)
  const nextTx = (T) => time.setNextBlockTimestamp(T)

  describe('deployment + owner config', () => {
    it('sets owner, feeRecipient and default fee', async () => {
      expect(await c.vesting.owner()).to.equal(c.owner.address)
      expect(await c.vesting.feeRecipient()).to.equal(c.feeRecipient.address)
      expect(await c.vesting.vestingFee()).to.equal(FEE)
      expect(await c.vesting.MAX_FEE()).to.equal(ethers.parseEther('1'))
    })
    it('constructor rejects a zero fee recipient', async () => {
      const F = await ethers.getContractFactory('VestingContract')
      await expect(F.deploy(ethers.ZeroAddress)).to.be.revertedWith('Invalid fee recipient')
    })
    it('setVestingFee / setFeeRecipient are owner only', async () => {
      await expect(c.vesting.connect(c.other).setVestingFee(1)).to.be.revertedWithCustomError(c.vesting, 'OwnableUnauthorizedAccount')
      await expect(c.vesting.connect(c.creator).setFeeRecipient(c.other.address)).to.be.revertedWithCustomError(c.vesting, 'OwnableUnauthorizedAccount')
      await expect(c.vesting.setVestingFee(5)).to.emit(c.vesting, 'VestingFeeUpdated').withArgs(5)
      await expect(c.vesting.setFeeRecipient(c.other.address)).to.emit(c.vesting, 'FeeRecipientUpdated').withArgs(c.other.address)
      expect(await c.vesting.vestingFee()).to.equal(5)
      expect(await c.vesting.feeRecipient()).to.equal(c.other.address)
    })
    it('fee cap is enforced (MAX_FEE ok, MAX_FEE+1 reverts); zero recipient rejected', async () => {
      await c.vesting.setVestingFee(ethers.parseEther('1'))
      await expect(c.vesting.setVestingFee(ethers.parseEther('1') + 1n)).to.be.revertedWith('Fee above MAX_FEE')
      await expect(c.vesting.setFeeRecipient(ethers.ZeroAddress)).to.be.revertedWith('Invalid address')
    })
  })

  describe('createVesting', () => {
    const base = async () => {
      const now = await time.latest()
      return [await c.token.getAddress(), c.ben.address, TOTAL, now + 100, 150, 100, 4, true]
    }
    it('reverts when msg.value is below vestingFee', async () => {
      const a = await base()
      await expect(c.vesting.connect(c.creator).createVesting(...a, { value: FEE - 1n })).to.be.revertedWith('Insufficient HYPE fee')
      await expect(c.vesting.connect(c.creator).createVesting(...a)).to.be.revertedWith('Insufficient HYPE fee')
    })
    it('reverts when numPeriods is 0', async () => {
      const a = await base(); a[6] = 0
      await expect(c.vesting.connect(c.creator).createVesting(...a, { value: FEE })).to.be.revertedWith('Invalid number of periods')
    })
    it('reverts when numPeriods is above 1000 (1000 itself is accepted)', async () => {
      const a = await base(); a[5] = 1; a[4] = 0; a[6] = 1001
      await expect(c.vesting.connect(c.creator).createVesting(...a, { value: FEE })).to.be.revertedWith('Invalid number of periods')
      a[6] = 1000
      await c.vesting.connect(c.creator).createVesting(...a, { value: FEE })
    })
    it('reverts when cliff is longer than the schedule (cliff == schedule is accepted)', async () => {
      const a = await base(); a[4] = 401 // span = 4 * 100
      await expect(c.vesting.connect(c.creator).createVesting(...a, { value: FEE })).to.be.revertedWith('Cliff exceeds schedule')
      a[4] = 400
      await c.vesting.connect(c.creator).createVesting(...a, { value: FEE })
    })
    it('reverts on zero beneficiary and zero token', async () => {
      let a = await base(); a[1] = ethers.ZeroAddress
      await expect(c.vesting.connect(c.creator).createVesting(...a, { value: FEE })).to.be.revertedWith('Invalid beneficiary')
      a = await base(); a[0] = ethers.ZeroAddress
      await expect(c.vesting.connect(c.creator).createVesting(...a, { value: FEE })).to.be.revertedWith('Invalid token address')
    })
    it('other input guards: amount 0, start in the past, period 0, schedule too long, no approval', async () => {
      let a = await base(); a[2] = 0
      await expect(c.vesting.connect(c.creator).createVesting(...a, { value: FEE })).to.be.revertedWith('Amount must be > 0')
      a = await base(); a[3] = (await time.latest()) - 10
      await expect(c.vesting.connect(c.creator).createVesting(...a, { value: FEE })).to.be.revertedWith('Start time in the past')
      a = await base(); a[5] = 0
      await expect(c.vesting.connect(c.creator).createVesting(...a, { value: FEE })).to.be.revertedWith('Period must be > 0')
      a = await base(); a[5] = 36500 * 86400; a[6] = 2
      await expect(c.vesting.connect(c.creator).createVesting(...a, { value: FEE })).to.be.revertedWith('Schedule too long')
      a = await base()
      await expect(c.vesting.connect(c.other).createVesting(...a, { value: FEE })).to.be.reverted // no balance/allowance
    })
    it('stores every field, emits VestingCreated, pulls tokens', async () => {
      const before = await c.token.balanceOf(c.creator.address)
      const { id, S, tx } = await create()
      expect(id).to.equal(0n)
      const v = await c.vesting.getVesting(0)
      expect([v.id, v.token, v.beneficiary, v.totalAmount, v.claimedAmount, v.startTime, v.cliffDuration, v.periodDuration, v.numPeriods, v.revocable, v.revoked, v.creator])
        .to.deep.equal([0n, await c.token.getAddress(), c.ben.address, TOTAL, 0n, S, 150n, 100n, 4n, true, false, c.creator.address])
      await expect(tx).to.emit(c.vesting, 'VestingCreated').withArgs(0, c.creator.address, c.ben.address, await c.token.getAddress(), TOTAL, S, 150, 100, 4, true)
      expect(before - (await c.token.balanceOf(c.creator.address))).to.equal(TOTAL)
      expect(await c.token.balanceOf(await c.vesting.getAddress())).to.equal(TOTAL)
    })
    it('forwards the fee to feeRecipient and refunds the excess', async () => {
      const a = await base()
      await expect(c.vesting.connect(c.creator).createVesting(...a, { value: FEE }))
        .to.changeEtherBalances([c.feeRecipient, c.creator], [FEE, -FEE])
      await expect(c.vesting.connect(c.creator).createVesting(...a, { value: FEE * 3n }))
        .to.changeEtherBalances([c.feeRecipient, c.creator], [FEE, -FEE])
      expect(await ethers.provider.getBalance(await c.vesting.getAddress())).to.equal(0n)
    })
    it('works with fee = 0 and a new fee after setVestingFee', async () => {
      await c.vesting.setVestingFee(0)
      await create({ fee: 0n })
      await c.vesting.setVestingFee(ethers.parseEther('0.5'))
      await expect(create({ fee: FEE })).to.be.revertedWith('Insufficient HYPE fee')
    })
  })

  describe('vesting math + claim', () => {
    // S = start; cliff 150, period 100, 4 periods, total 1000
    it('nothing is claimable before the cliff ends', async () => {
      const { id, S } = await create()
      for (const d of [-50n, 0n, 99n, 100n, 140n]) {
        await at(S + d) // views see the next second; see TimeProbe check below
        expect(await c.vesting.claimable(id)).to.equal(0n, `d=${d}`)
      }
      await nextTx(S + 145n)
      await expect(c.vesting.connect(c.ben).claim(id)).to.be.revertedWith('Nothing to claim')
    })
    it('vested amount follows the period math at each boundary; final period releases 100%', async () => {
      const { id, S } = await create()
      const expected = [[0n, 0n], [149n, 0n], [150n, 250n], [199n, 250n], [200n, 500n], [299n, 500n], [300n, 750n], [399n, 750n], [400n, 1000n], [5000n, 1000n]]
      for (const [d, e] of expected) {
        await at(S + d)
        const seen = await c.probe.ts()
        expect(seen - S).to.equal(d) // the eth_call is evaluated at exactly S+d
        expect(await c.vesting.vestedAmount(id)).to.equal(e, `d=${d}`)
        expect(await c.vesting.claimable(id)).to.equal(e)
      }
    })
    it('no dust: total not divisible by periods is fully released, contract ends at 0', async () => {
      const { id, S } = await create({ amount: 1003n, cliff: 0 })
      const got = []
      for (const d of [100n, 200n, 300n, 400n]) {
        await nextTx(S + d)
        await c.vesting.connect(c.ben).claim(id)
        got.push(await c.token.balanceOf(c.ben.address))
      }
      expect(got).to.deep.equal([250n, 501n, 752n, 1003n]) // floor(1003*k/4); last period pays the remainder
      expect(await c.token.balanceOf(await c.vesting.getAddress())).to.equal(0n)
      expect((await c.vesting.getVesting(id)).claimedAmount).to.equal(1003n)
    })
    it('claim releases all accrued periods at once and emits Claimed', async () => {
      const { id, S } = await create()
      await nextTx(S + 320n)
      await expect(c.vesting.connect(c.ben).claim(id)).to.emit(c.vesting, 'Claimed').withArgs(id, c.ben.address, await c.token.getAddress(), 750)
      expect(await c.token.balanceOf(c.ben.address)).to.equal(750n)
    })
    it('claiming twice in the same period reverts "Nothing to claim" (no second transfer)', async () => {
      const { id, S } = await create()
      const tok = await c.token.getAddress()
      await nextTx(S + 210n)
      await c.vesting.connect(c.ben).claim(id) // period 2 => 500
      await nextTx(S + 220n)
      await expect(c.vesting.connect(c.ben).claim(id)).to.be.revertedWith('Nothing to claim')
      expect(await c.token.balanceOf(c.ben.address)).to.equal(500n)
      await nextTx(S + 399n) // last second of period 3 => 250 more, exactly once
      await expect(c.vesting.connect(c.ben).claim(id)).to.emit(c.vesting, 'Claimed').withArgs(id, c.ben.address, tok, 250)
    })
    it('only the beneficiary can claim', async () => {
      const { id, S } = await create()
      await nextTx(S + 400n)
      await expect(c.vesting.connect(c.creator).claim(id)).to.be.revertedWith('Not the beneficiary')
      await expect(c.vesting.connect(c.other).claim(id)).to.be.revertedWith('Not the beneficiary')
      await c.vesting.connect(c.ben).claim(id)
    })
    it('unknown id: claim reverts, views return 0, getVesting returns an empty struct', async () => {
      await expect(c.vesting.connect(c.ben).claim(7)).to.be.revertedWith('Vesting not found')
      await expect(c.vesting.connect(c.creator).revoke(7)).to.be.revertedWith('Vesting not found')
      expect(await c.vesting.vestedAmount(7)).to.equal(0n)
      expect(await c.vesting.claimable(7)).to.equal(0n)
      const v = await c.vesting.getVesting(7)
      expect(v.token).to.equal(ethers.ZeroAddress)
      expect(v.totalAmount).to.equal(0n)
    })
    it('zero cliff: first portion vests after one full period (not at start)', async () => {
      const { id, S } = await create({ cliff: 0 })
      await at(S + 99n); expect(await c.vesting.vestedAmount(id)).to.equal(0n)
      await at(S + 100n); expect(await c.vesting.vestedAmount(id)).to.equal(250n)
    })
    it('single period: everything vests at start + period', async () => {
      const { id, S } = await create({ n: 1, cliff: 0, period: 500 })
      await at(S + 499n); expect(await c.vesting.vestedAmount(id)).to.equal(0n)
      await at(S + 500n); expect(await c.vesting.vestedAmount(id)).to.equal(1000n)
    })
  })

  describe('revoke', () => {
    it('only the creator can revoke', async () => {
      const { id } = await create()
      await expect(c.vesting.connect(c.ben).revoke(id)).to.be.revertedWith('Not the creator')
      await expect(c.vesting.connect(c.other).revoke(id)).to.be.revertedWith('Not the creator')
    })
    it('a non-revocable schedule cannot be revoked', async () => {
      const { id } = await create({ revocable: false })
      await expect(c.vesting.connect(c.creator).revoke(id)).to.be.revertedWith('Not revocable')
    })
    it('returns the unvested remainder to the creator; beneficiary keeps what had vested', async () => {
      const { id, S } = await create()
      const cBefore = await c.token.balanceOf(c.creator.address)
      await nextTx(S + 250n) // 2 periods elapsed => 500 vested
      await expect(c.vesting.connect(c.creator).revoke(id)).to.emit(c.vesting, 'Revoked').withArgs(id, c.creator.address, await c.token.getAddress(), 500, 500)
      expect((await c.token.balanceOf(c.creator.address)) - cBefore).to.equal(500n)
      const v = await c.vesting.getVesting(id)
      expect(v.revoked).to.equal(true)
      expect(v.totalAmount).to.equal(500n)
      // frozen: vested stays 500 forever
      await at(S + 10000n)
      expect(await c.vesting.vestedAmount(id)).to.equal(500n)
      expect(await c.vesting.claimable(id)).to.equal(500n)
      await c.vesting.connect(c.ben).claim(id)
      expect(await c.token.balanceOf(c.ben.address)).to.equal(500n)
      expect(await c.token.balanceOf(await c.vesting.getAddress())).to.equal(0n)
      await expect(c.vesting.connect(c.ben).claim(id)).to.be.revertedWith('Nothing to claim')
    })
    it('revoking twice reverts', async () => {
      const { id, S } = await create()
      await nextTx(S + 250n)
      await c.vesting.connect(c.creator).revoke(id)
      await expect(c.vesting.connect(c.creator).revoke(id)).to.be.revertedWith('Already revoked')
    })
    it('revoke after a partial claim: only the never-vested part returns', async () => {
      const { id, S } = await create()
      await nextTx(S + 200n); await c.vesting.connect(c.ben).claim(id) // claimed 500
      await nextTx(S + 310n) // vested 750
      await expect(c.vesting.connect(c.creator).revoke(id)).to.emit(c.vesting, 'Revoked').withArgs(id, c.creator.address, await c.token.getAddress(), 250, 750)
      await c.vesting.connect(c.ben).claim(id)
      expect(await c.token.balanceOf(c.ben.address)).to.equal(750n)
      expect(await c.token.balanceOf(await c.vesting.getAddress())).to.equal(0n)
    })
    it('revoke before the cliff returns everything; beneficiary gets nothing', async () => {
      const { id, S } = await create()
      const cBefore = await c.token.balanceOf(c.creator.address)
      await nextTx(S + 10n)
      await c.vesting.connect(c.creator).revoke(id)
      expect((await c.token.balanceOf(c.creator.address)) - cBefore).to.equal(1000n)
      await expect(c.vesting.connect(c.ben).claim(id)).to.be.revertedWith('Nothing to claim')
    })
    it('revoke when fully vested reverts "Nothing to revoke"', async () => {
      const { id, S } = await create()
      await nextTx(S + 400n)
      await expect(c.vesting.connect(c.creator).revoke(id)).to.be.revertedWith('Nothing to revoke')
    })
  })

  describe('listings', () => {
    it('getUserVestings lists a schedule for creator and beneficiary; once if they are the same', async () => {
      await create() // id 0: creator -> ben
      await create({ beneficiary: c.creator.address }) // id 1: creator -> creator
      expect((await c.vesting.getUserVestings(c.creator.address)).map(Number)).to.deep.equal([0, 1])
      expect((await c.vesting.getUserVestings(c.ben.address)).map(Number)).to.deep.equal([0])
      expect((await c.vesting.getUserVestings(c.other.address)).map(Number)).to.deep.equal([])
    })
    it('getTokenVestings lists every schedule of a token', async () => {
      const t2 = await (await ethers.getContractFactory('MockERC20')).deploy('B', 'B', 6)
      await t2.mint(c.creator.address, 10n ** 12n)
      await t2.connect(c.creator).approve(await c.vesting.getAddress(), ethers.MaxUint256)
      await create(); await create({ token: t2 }); await create()
      expect((await c.vesting.getTokenVestings(await c.token.getAddress())).map(Number)).to.deep.equal([0, 2])
      expect((await c.vesting.getTokenVestings(await t2.getAddress())).map(Number)).to.deep.equal([1])
    })
  })

  describe('non-standard ERC20s (report only)', () => {
    it('fee-on-transfer token: records the amount RECEIVED (900 of 1000), vests and pays that', async () => {
      const f = await (await ethers.getContractFactory('FeeOnTransferToken')).deploy()
      await f.mint(c.creator.address, 10000n)
      await f.connect(c.creator).approve(await c.vesting.getAddress(), ethers.MaxUint256)
      const { id, S } = await create({ token: f, cliff: 0 })
      expect((await c.vesting.getVesting(id)).totalAmount).to.equal(900n)
      await nextTx(S + 400n)
      await c.vesting.connect(c.ben).claim(id) // 900 sent, beneficiary receives 810 after the token's own 10% cut
      expect(await f.balanceOf(c.ben.address)).to.equal(810n)
      expect(await f.balanceOf(await c.vesting.getAddress())).to.equal(0n)
    })
    it('no-return-value token (USDT style) works through SafeERC20', async () => {
      const n = await (await ethers.getContractFactory('NoReturnToken')).deploy()
      await n.mint(c.creator.address, 5000n)
      await n.connect(c.creator).approve(await c.vesting.getAddress(), 5000n)
      const { id, S } = await create({ token: n, cliff: 0 })
      await nextTx(S + 400n)
      await c.vesting.connect(c.ben).claim(id)
      expect(await n.balanceOf(c.ben.address)).to.equal(1000n)
    })
    it('token returning false on transferFrom is rejected (SafeERC20FailedOperation)', async () => {
      const f = await (await ethers.getContractFactory('FalseReturnToken')).deploy()
      await f.mint(c.creator.address, 5000n)
      await expect(create({ token: f })).to.be.revertedWithCustomError(c.vesting, 'SafeERC20FailedOperation')
    })
    it('an EOA / non-token address as token reverts', async () => {
      await expect(create({ token: c.other.address })).to.be.reverted
    })
  })

  describe('cross-check src/lib/vestingModel.ts vs contract.vestedAmount()', () => {
    let model
    before(async () => {
      model = await import(pathToFileURL(path.resolve(__dirname, '../../src/lib/vestingModel.ts')).href)
    })
    const toSchedule = (v) => ({ totalAmount: v.totalAmount, claimedAmount: v.claimedAmount, startTime: v.startTime, cliffDuration: v.cliffDuration, periodDuration: v.periodDuration, numPeriods: v.numPeriods, revoked: v.revoked })

    const cases = [
      { name: 'cliff 150 / 4 x 100', o: {}, offs: [-60n, 0n, 99n, 100n, 149n, 150n, 151n, 199n, 200n, 250n, 299n, 300n, 399n, 400n, 401n, 9000n] },
      { name: 'no cliff / uneven total 1003', o: { amount: 1003n, cliff: 0 }, offs: [0n, 50n, 99n, 100n, 101n, 199n, 200n, 300n, 399n, 400n, 1000n] },
      { name: 'cliff == whole schedule', o: { cliff: 400 }, offs: [0n, 200n, 399n, 400n, 401n, 800n] },
      { name: '7 periods x 3600s, large total', o: { amount: 123456789012345678901234567n, cliff: 7200, period: 3600, n: 7 }, offs: [0n, 3599n, 7199n, 7200n, 10799n, 10800n, 14400n, 25199n, 25200n, 99999n] },
    ]
    for (const cs of cases) {
      it(`matches at every sampled timestamp: ${cs.name}`, async () => {
        const { id, S } = await create(cs.o)
        let n = 0
        for (const d of cs.offs) {
          await at(S + d)
          const seen = await c.probe.ts()
          const v = await c.vesting.getVesting(id)
          const onchain = await c.vesting.vestedAmount(id)
          const claimable = await c.vesting.claimable(id)
          const m = model.vestedAmount(toSchedule(v), seen)
          expect(m).to.equal(onchain, `vested @ S+${d}`)
          expect(model.claimableAmount(toSchedule(v), seen)).to.equal(claimable, `claimable @ S+${d}`)
          n++
        }
        console.log(`        compared ${n} timestamps, 0 mismatches`)
      })
    }
    it('matches for a revoked (frozen) schedule and after claims', async () => {
      const { id, S } = await create()
      await nextTx(S + 220n); await c.vesting.connect(c.ben).claim(id)
      await nextTx(S + 330n); await c.vesting.connect(c.creator).revoke(id)
      for (const d of [332n, 500n, 9999n]) {
        await at(S + d)
        const seen = await c.probe.ts()
        const v = await c.vesting.getVesting(id)
        expect(model.vestedAmount(toSchedule(v), seen)).to.equal(await c.vesting.vestedAmount(id))
        expect(model.claimableAmount(toSchedule(v), seen)).to.equal(await c.vesting.claimable(id))
        expect(model.scheduleStatus(toSchedule(v), seen)).to.equal('revoked')
      }
    })
    it('scheduleStatus / nextUnlockTime sanity against on-chain state', async () => {
      const { id, S } = await create()
      const sched = async () => toSchedule(await c.vesting.getVesting(id))
      expect(model.scheduleStatus(await sched(), S - 10n)).to.equal('pending')
      expect(model.nextUnlockTime(await sched(), S - 10n)).to.equal(S + 150n) // cliff end releases 1 period at once
      expect(model.scheduleStatus(await sched(), S + 150n)).to.equal('active')
      expect(model.nextUnlockTime(await sched(), S + 150n)).to.equal(S + 200n)
      expect(model.scheduleStatus(await sched(), S + 400n)).to.equal('completed')
      expect(model.nextUnlockTime(await sched(), S + 400n)).to.equal(null)
    })
  })
})
