const { expect } = require('chai')
const { ethers, network } = require('hardhat')
const { setCode, setStorageAt, time } = require('@nomicfoundation/hardhat-network-helpers')
const { createPublicClient, custom } = require('viem')
const { ELYLOCK_CONTRACT_ADDRESS: locker, ELYSIUM_CHAIN_ID: chainId } = require('../src/config/constants.ts')
const { lockCalls, recoveryKey, originalOrder, previousLock, verifyDelivery, lockId } = require('../src/flow/lock.ts')

describe('Spice Flow lock handoff', function () {
  it('only offers a new quote after proven cancellation with no prior execution', async function () {
    const call = { status: 'unsubmitted', transactionHash: null, nonce: null }
    const execution = { status: 'awaiting-wallet', recoveryKey: 'same', calls: [call, call] }
    const step = { status: 'error', transactionHash: null }
    const cancelled = { actionId: 'stopped', status: 'error', externalExecution: execution, intents: [{ steps: [step] }] }
    const check = async id => {
      expect(id).to.equal('stopped')
      return 'cancelled'
    }
    expect(await previousLock([cancelled], 'same', check)).to.equal(null)
    for (const outcome of ['unresolved', 'completed'])
      expect(await previousLock([cancelled], 'same', async () => outcome)).to.equal(cancelled)
    for (const changed of [
      { status: 'success' },
      { intents: [{ steps: [{ ...step, status: 'success' }, step] }] },
      { intents: [{ steps: [{ ...step, transactionHash: ethers.ZeroHash }] }] },
      { intents: [{ steps: [{ ...step, status: 'executing' }] }] },
      { externalExecution: { ...execution, calls: [{ ...call, status: 'prepared' }, call] } },
    ]) {
      const held = { ...cancelled, ...changed, actionId: 'held' }
      expect(await previousLock([cancelled, held], 'same', check)).to.equal(held)
    }
  })

  it('verifies delivery, executes the two reviewed calls as the owner and verifies proof locally', async function () {
    expect(network.name).to.equal('hardhat')
    const [router, alice, feeRecipient] = await ethers.getSigners()
    const owner = alice.address
    const token = await (await ethers.getContractFactory('MockToken')).deploy()
    const deployed = await (await ethers.getContractFactory('ElyLock')).deploy(feeRecipient.address)
    await deployed.setLockFee(ethers.parseEther('0.2'))
    // Mirror the initialized local contract at the address encoded by the actual app.
    await setCode(locker, await ethers.provider.getCode(deployed.target))
    for (let i = 0; i < 4; i++) await setStorageAt(locker, i, await ethers.provider.getStorage(deployed.target, i))
    const contract = deployed.attach(locker)
    const reader = createPublicClient({ transport: custom(network.provider) })
    const receipt = async tx => reader.getTransactionReceipt({ hash: (await tx).hash })
    const amount = 100_000_000n
    const order = { owner, token: token.target, amount, unlockTime: BigInt(await time.latest()) + 86400n,
      label: 'Team', fee: await contract.lockFee() }
    const ctx = { chainId, destinationToken: token.target, executorAddress: owner, beneficiary: owner }
    for (const change of [{ chainId: 8453 }, { executorAddress: router.address }, { beneficiary: router.address },
      { destinationToken: locker }]) expect(() => lockCalls(order, amount, { ...ctx, ...change })).to.throw()
    expect(() => lockCalls(order, amount - 1n, ctx)).to.throw()
    const calls = lockCalls(order, amount, ctx)
    const execution = { calls: calls.map(c => ({ ...c, value: String(c.value) })), inputToken: token.target,
      chainId, executor: owner, inputAmount: String(amount), recoveryKey: recoveryKey(order) }
    expect(originalOrder(execution, owner)).to.deep.equal(order)
    expect(() => originalOrder(execution, router.address)).to.throw()
    expect(() => originalOrder({ ...execution, calls: [{ ...calls[0], to: locker }, calls[1]] }, owner)).to.throw()
    for (const change of [{ label: 'Other' }, { unlockTime: 1n }, { fee: 0n }, { amount: 1n }])
      expect(recoveryKey({ ...order, ...change })).not.to.equal(execution.recoveryKey)

    const delivery = await receipt(token.transfer(owner, amount))
    const verify = (r, balance) => verifyDelivery(order, router.address, delivery.transactionHash, r, balance)
    verify(delivery, await token.balanceOf(owner))
    expect(() => verify(delivery, amount - 1n)).to.throw()
    expect(() => verify({ ...delivery, status: 'reverted' }, amount)).to.throw()
    expect(() => verify({ ...delivery, logs: [] }, amount)).to.throw()
    expect(() => verify({ ...delivery, logs: [...delivery.logs, ...delivery.logs] }, amount)).to.throw()
    const approval = await receipt(alice.sendTransaction(calls[0]))
    expect(await token.allowance(owner, locker)).to.equal(amount)
    expect(() => lockId(order, approval.transactionHash, approval)).to.throw()
    const locked = await receipt(alice.sendTransaction(calls[1]))
    const id = lockId(order, locked.transactionHash, locked)
    expect(id).to.equal(0n)
    expect((await contract.getLock(id)).owner).to.equal(owner)
    expect(await token.allowance(owner, locker)).to.equal(0n)
    expect(await contract.lockCount()).to.equal(1n)
    for (const change of [{ status: 'reverted' }, { logs: [] }, { from: router.address }, { to: token.target },
      { logs: locked.logs.map(l => ({ ...l, address: token.target })) }, { logs: [...locked.logs, ...locked.logs] }])
      expect(() => lockId(order, locked.transactionHash, { ...locked, ...change })).to.throw()
    for (const change of [{ owner: router.address }, { token: locker }, { amount: 1n }, { label: 'Other' }, { unlockTime: 1n }])
      expect(() => lockId({ ...order, ...change }, locked.transactionHash, locked)).to.throw()
    expect(() => lockId(order, approval.transactionHash, locked)).to.throw()
  })
})
