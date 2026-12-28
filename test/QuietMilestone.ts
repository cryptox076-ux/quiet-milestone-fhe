import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

void describe('QuietMilestone (ERC-7984 custody)', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const publicClient = await viem.getPublicClient();
  const [client, contractor, stranger] = await viem.getWalletClients();

  type Addr = `0x${string}`;
  type Token = Awaited<ReturnType<typeof viem.deployContract<'MockConfidentialUSD'>>>;
  type Escrow = Awaited<ReturnType<typeof viem.deployContract<'QuietMilestone'>>>;

  async function deploy() {
    const token = await viem.deployContract('MockConfidentialUSD', []);
    const escrow = await viem.deployContract('QuietMilestone', [token.address, contractor.account.address]);
    await token.write.faucet([5000n]);
    await token.write.faucet([5000n], { account: stranger.account });
    return { token, escrow };
  }

  async function enc(value: bigint, contractAddress: Addr, user: Addr) {
    return fhevm.helpers.encryptUint64({ value, contractAddress, userAddress: user });
  }

  async function clear(handle: Addr, contractAddress: Addr, user: Addr) {
    return fhevm.helpers.decryptUint64({ euint64: handle, contractAddress, userAddress: user });
  }

  async function tokenBalance(token: Token, who: { account: { address: Addr } }) {
    const h = await token.read.confidentialBalanceOf([who.account.address]);
    if (h === '0x0000000000000000000000000000000000000000000000000000000000000000') return 0n;
    return clear(h, token.address, who.account.address);
  }

  async function addMilestone(escrow: Escrow, amount: bigint) {
    const m = await enc(amount, escrow.address, client.account.address);
    await escrow.write.addMilestone([m.externalEuint64, m.inputProof]);
  }

  async function fund(token: Token, escrow: Escrow, amount: bigint, from = client) {
    const f = await enc(amount, token.address, from.account.address);
    const hash = await token.write.confidentialTransferAndCall(
      [escrow.address, f.externalEuint64, f.inputProof, '0x'],
      { account: from.account },
    );
    return publicClient.waitForTransactionReceipt({ hash });
  }

  async function escrowed(escrow: Escrow) {
    return clear(await escrow.read.escrowBalance(), escrow.address, client.account.address);
  }

  async function released(escrow: Escrow) {
    return clear(await escrow.read.contractorBalance(), escrow.address, contractor.account.address);
  }

  async function reverts(p: Promise<unknown>) {
    await assert.rejects(p);
  }

  void it('deploys with the token, client and contractor wired and zero encrypted balances', async function () {
    const { token, escrow } = await deploy();
    assert.equal(((await escrow.read.token()) as string).toLowerCase(), token.address.toLowerCase());
    assert.equal(((await escrow.read.client()) as string).toLowerCase(), client.account.address.toLowerCase());
    assert.equal(((await escrow.read.contractor()) as string).toLowerCase(), contractor.account.address.toLowerCase());
    assert.equal(await escrow.read.cancelled(), false);
    assert.equal(await escrow.read.milestoneCount(), 0n);
    assert.equal(await escrowed(escrow), 0n);
    assert.equal(await released(escrow), 0n);
  });

  void it('rejects a zero contractor or the client itself as contractor', async function () {
    const token = await viem.deployContract('MockConfidentialUSD', []);
    await reverts(viem.deployContract('QuietMilestone', [token.address, '0x0000000000000000000000000000000000000000']));
    await reverts(viem.deployContract('QuietMilestone', [token.address, client.account.address]));
    await reverts(
      viem.deployContract('QuietMilestone', ['0x0000000000000000000000000000000000000000', contractor.account.address]),
    );
  });

  void it('happy path: fund with confidential tokens, submit, approve, contractor receives real tokens', async function () {
    const { token, escrow } = await deploy();
    await addMilestone(escrow, 300n);
    await addMilestone(escrow, 200n);
    assert.equal(await escrow.read.milestoneCount(), 2n);
    assert.equal(
      await clear(await escrow.read.milestoneAmount([0n]), escrow.address, contractor.account.address),
      300n,
    );

    const before = await tokenBalance(token, client);
    await fund(token, escrow, 1000n);
    assert.equal(await escrowed(escrow), 1000n);
    assert.equal(await tokenBalance(token, client), before - 1000n);

    await escrow.write.submit([0n], { account: contractor.account });
    assert.equal(await escrow.read.statusOf([0n]), 1);
    await escrow.write.approve([0n]);
    assert.equal(await escrow.read.statusOf([0n]), 2);

    assert.equal(await released(escrow), 300n);
    assert.equal(await escrowed(escrow), 700n);
    assert.equal(await tokenBalance(token, contractor), 300n);

    await escrow.write.submit([1n], { account: contractor.account });
    await escrow.write.approve([1n]);
    assert.equal(await released(escrow), 500n);
    assert.equal(await escrowed(escrow), 500n);
    assert.equal(await tokenBalance(token, contractor), 500n);
  });

  void it('shortfall: approval is silently capped to the escrowed balance and does not revert', async function () {
    const { token, escrow } = await deploy();
    await addMilestone(escrow, 300n);
    await addMilestone(escrow, 900n);
    await fund(token, escrow, 1000n);

    await escrow.write.submit([0n], { account: contractor.account });
    await escrow.write.approve([0n]);
    await escrow.write.submit([1n], { account: contractor.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: await escrow.write.approve([1n]) });
    assert.equal(receipt.status, 'success');
    assert.equal(await escrow.read.statusOf([1n]), 2);

    assert.equal(await released(escrow), 1000n);
    assert.equal(await escrowed(escrow), 0n);
    assert.equal(await tokenBalance(token, contractor), 1000n);
  });

  void it('shortfall from the start: approving with an empty escrow pays zero and succeeds', async function () {
    const { token, escrow } = await deploy();
    await addMilestone(escrow, 300n);
    await escrow.write.submit([0n], { account: contractor.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: await escrow.write.approve([0n]) });
    assert.equal(receipt.status, 'success');
    assert.equal(await released(escrow), 0n);
    assert.equal(await tokenBalance(token, contractor), 0n);
  });

  void it('funding more than the client owns moves nothing and credits nothing, without reverting', async function () {
    const { token, escrow } = await deploy();
    const before = await tokenBalance(token, client);
    const receipt = await fund(token, escrow, before + 1n);
    assert.equal(receipt.status, 'success');
    assert.equal(await escrowed(escrow), 0n);
    assert.equal(await tokenBalance(token, client), before);
  });

  void it('deposits from a stranger are returned to the stranger and not credited', async function () {
    const { token, escrow } = await deploy();
    const before = await tokenBalance(token, stranger);
    await fund(token, escrow, 400n, stranger);
    assert.equal(await escrowed(escrow), 0n);
    assert.equal(await tokenBalance(token, stranger), before);
  });

  void it('rejects callback calls that do not come from the configured token', async function () {
    const { escrow } = await deploy();
    const zero = '0x0000000000000000000000000000000000000000000000000000000000000000';
    await reverts(
      escrow.write.onConfidentialTransferReceived([client.account.address, client.account.address, zero, '0x'], {
        account: stranger.account,
      }),
    );
  });

  void it('cancel refunds all unreleased tokens to the client and keeps released tokens with the contractor', async function () {
    const { token, escrow } = await deploy();
    await addMilestone(escrow, 300n);
    await fund(token, escrow, 1000n);
    await escrow.write.submit([0n], { account: contractor.account });
    await escrow.write.approve([0n]);

    const clientBefore = await tokenBalance(token, client);
    await escrow.write.cancel();
    assert.equal(await escrow.read.cancelled(), true);
    assert.equal(await escrowed(escrow), 0n);
    assert.equal(await clear(await escrow.read.refundedToClient(), escrow.address, client.account.address), 700n);
    assert.equal(await tokenBalance(token, client), clientBefore + 700n);
    assert.equal(await tokenBalance(token, contractor), 300n);
  });

  void it('cancel with an empty escrow succeeds and refunds zero', async function () {
    const { token, escrow } = await deploy();
    await escrow.write.cancel();
    assert.equal(await escrow.read.cancelled(), true);
    assert.equal(await clear(await escrow.read.refundedToClient(), escrow.address, client.account.address), 0n);
    assert.equal(await tokenBalance(token, client), 5000n);
  });

  void it('after cancellation: funding is returned, and submit/approve/add/cancel again revert on public state', async function () {
    const { token, escrow } = await deploy();
    await addMilestone(escrow, 300n);
    await fund(token, escrow, 500n);
    await escrow.write.submit([0n], { account: contractor.account });
    await escrow.write.cancel();

    const before = await tokenBalance(token, client);
    await fund(token, escrow, 100n);
    assert.equal(await tokenBalance(token, client), before);

    await reverts(escrow.write.approve([0n]));
    await reverts(escrow.write.submit([0n], { account: contractor.account }));
    await reverts(escrow.write.cancel());
    const m = await enc(1n, escrow.address, client.account.address);
    await reverts(escrow.write.addMilestone([m.externalEuint64, m.inputProof]));
  });

  void it('unauthorized calls revert: stranger and contractor cannot add, approve or cancel; client cannot submit', async function () {
    const { token, escrow } = await deploy();
    await addMilestone(escrow, 300n);
    await fund(token, escrow, 1000n);

    const m = await enc(5n, escrow.address, stranger.account.address);
    await reverts(escrow.write.addMilestone([m.externalEuint64, m.inputProof], { account: stranger.account }));
    await reverts(escrow.write.submit([0n]));
    await reverts(escrow.write.submit([0n], { account: stranger.account }));

    await escrow.write.submit([0n], { account: contractor.account });
    await reverts(escrow.write.approve([0n], { account: contractor.account }));
    await reverts(escrow.write.approve([0n], { account: stranger.account }));
    await reverts(escrow.write.cancel({ account: contractor.account }));
    await reverts(escrow.write.cancel({ account: stranger.account }));

    assert.equal(await escrowed(escrow), 1000n);
    assert.equal(await tokenBalance(token, contractor), 0n);
  });

  void it('status rules: cannot approve before submit, cannot submit or approve twice, unknown ids revert', async function () {
    const { escrow } = await deploy();
    await addMilestone(escrow, 300n);
    await reverts(escrow.write.approve([0n]));
    await escrow.write.submit([0n], { account: contractor.account });
    await reverts(escrow.write.submit([0n], { account: contractor.account }));
    await escrow.write.approve([0n]);
    await reverts(escrow.write.approve([0n]));
    await reverts(escrow.write.submit([0n], { account: contractor.account }));
    await reverts(escrow.read.statusOf([7n]));
    await reverts(escrow.write.submit([7n], { account: contractor.account }));
  });

  void it('ACL: client and contractor can decrypt what they are allowed to; a stranger cannot', async function () {
    const { token, escrow } = await deploy();
    await addMilestone(escrow, 300n);
    await fund(token, escrow, 1000n);
    await escrow.write.submit([0n], { account: contractor.account });
    await escrow.write.approve([0n]);
    await escrow.write.cancel();

    const esc = await escrow.read.escrowBalance();
    const rel = await escrow.read.contractorBalance();
    const ref = await escrow.read.refundedToClient();
    const amt = await escrow.read.milestoneAmount([0n]);

    assert.equal(await clear(esc, escrow.address, client.account.address), 0n);
    assert.equal(await clear(rel, escrow.address, client.account.address), 300n);
    assert.equal(await clear(rel, escrow.address, contractor.account.address), 300n);
    assert.equal(await clear(ref, escrow.address, client.account.address), 700n);
    assert.equal(await clear(amt, escrow.address, client.account.address), 300n);
    assert.equal(await clear(amt, escrow.address, contractor.account.address), 300n);

    await reverts(clear(esc, escrow.address, stranger.account.address));
    await reverts(clear(rel, escrow.address, stranger.account.address));
    await reverts(clear(ref, escrow.address, stranger.account.address));
    await reverts(clear(amt, escrow.address, stranger.account.address));
    // The contractor is not allowed to see the client's escrow or refund handles.
    await reverts(clear(esc, escrow.address, contractor.account.address));
    await reverts(clear(ref, escrow.address, contractor.account.address));

    // Token balances: only the holder can decrypt its own confidential balance.
    const contractorToken = await token.read.confidentialBalanceOf([contractor.account.address]);
    assert.equal(await clear(contractorToken, token.address, contractor.account.address), 300n);
    await reverts(clear(contractorToken, token.address, stranger.account.address));
    await reverts(clear(contractorToken, token.address, client.account.address));
  });
});
