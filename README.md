# QuietMilestone

Confidential milestone escrow for staged work, built for the **BNB Chain Privacy Hackathon, Zama Track**
(https://hackquest.io/en/hackathons/BNB-Privacy-Hackathon).

A client (for example a homeowner doing a self-managed renovation) pays a contractor in stages using a confidential
ERC-7984 token such as **cUSDCMock** on BNB Chain testnet. Everyone can see _that_ a stage was delivered and approved.
Nobody except the two parties can see how much each stage costs, how much is held in escrow, or how much has been paid out.

## Architecture

```
 client ── confidentialTransferAndCall(escrow, encAmount, proof) ──▶ ERC-7984 token (cUSDCMock)
                                                                      │ tokens move: min(amount, client balance)
                                                                      ▼
                                                        QuietMilestone.onConfidentialTransferReceived
                                                                      │ credits the encrypted amount actually moved
 contractor ── submit(id) ─────────────▶ QuietMilestone
 client ───── approve(id) ─────────────▶ QuietMilestone ── confidentialTransfer(contractor, min(milestone, escrow)) ──▶ token
 client ───── cancel() ────────────────▶ QuietMilestone ── confidentialTransfer(client, remaining escrow) ──────────▶ token
```

| Contract                                  | Role                                                                                                                                                                                                           |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contracts/QuietMilestone.sol`            | Escrow. Implements `IERC7984Receiver`, custodies the confidential token, releases milestones, refunds on cancel.                                                                                               |
| `contracts/mocks/MockConfidentialUSD.sol` | Local ERC-7984 token (OpenZeppelin Confidential Contracts) with an open `faucet` for tests and demos. On BSC testnet the escrow points at the official cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78`. |
| `web/`                                    | Vite web demo: interactive walkthrough (no wallet) plus a BSC testnet panel.                                                                                                                                   |
| `scripts/deploy-bsc-testnet.mjs`          | Deploys to BSC testnet (chain id 97) with a testnet-only key.                                                                                                                                                  |

Libraries: `@fhevm/solidity` 0.14 (`ZamaMultiChainConfig`, supports BSC testnet chain id 97), `@openzeppelin/confidential-contracts` ERC-7984.

## Privacy model

| Data                                                                             | Visibility                                               |
| -------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Milestone amounts                                                                | Encrypted. Decryptable by the client and the contractor. |
| Escrowed token balance                                                           | Encrypted. Decryptable by the client.                    |
| Total released to contractor                                                     | Encrypted. Decryptable by the client and the contractor. |
| Total refunded to client                                                         | Encrypted. Decryptable by the client.                    |
| Token balances of each wallet                                                    | Encrypted by ERC-7984. Decryptable by the holder.        |
| Milestone count, milestone status, cancelled flag, party addresses, event timing | Public                                                   |

Rules that keep balances from leaking:

- **Funding** uses the ERC-7984 callback. The token itself moves nothing (instead of reverting) when the payer lacks funds, and the escrow credits exactly the encrypted amount that moved.
- **Approval** releases `min(milestone amount, escrowed)` computed with `FHE.select`. An underfunded approval succeeds, so a revert never tells an observer that the escrow was short.
- **Refund / cancel** returns the whole remaining encrypted escrow to the client and succeeds even if nothing is left.
- **Unwanted deposits** (from anyone other than the client, or after cancellation) are sent back to the sender in the same transaction. The decision uses only public data.
- Reverts only happen on public conditions: wrong caller, wrong milestone status, unknown milestone id, already cancelled.

## How it differs from a plain escrow

A plain on-chain escrow publishes the deposit, every milestone price and every payout, and an "insufficient balance" revert reveals the escrow balance. QuietMilestone keeps all amounts as FHE ciphertexts, settles shortfalls silently, refunds with an encrypted transfer, and holds real ERC-7984 confidential tokens rather than an internal ledger.

## Tests

```bash
npm install --legacy-peer-deps
npx hardhat test
```

Result: **14 passing** (Hardhat 3 + `@fhevm/hardhat-plugin-v3` mock coprocessor).

- deploys with token, client and contractor wired, zero encrypted balances
- rejects a zero contractor, or the client as its own contractor
- happy path: encrypted funding moves real confidential tokens into escrow; submit + approve pays the contractor tokens
- shortfall: approval silently capped to the escrowed balance, no revert
- shortfall from the start: approving an empty escrow pays zero and succeeds
- funding more than the client owns moves nothing and credits nothing, no revert
- deposits from a stranger are returned
- callback calls not coming from the configured token are rejected
- cancel refunds all unreleased tokens to the client; released tokens stay with the contractor
- cancel with an empty escrow succeeds and refunds zero
- after cancellation, funding is returned and submit / approve / add / cancel revert on public state
- unauthorized calls revert (stranger, contractor, client acting as contractor)
- status rules: no approve before submit, no double submit or approve, unknown ids revert
- ACL: client and contractor decrypt only what they are allowed to; strangers cannot decrypt anything

## Web demo

Live demo (GitHub Pages): https://cryptox076-ux.github.io/quiet-milestone-fhe/

Demo video script: [docs/demo-video-script.md](docs/demo-video-script.md)

```bash
cd web
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in web/dist
```

- **Walkthrough (no wallet):** runs the same rules as the contract in the browser. Create milestones, fund with encrypted tokens, have a stranger try to deposit, submit, approve (including the silent shortfall cap), and cancel & refund. Switch "View as" between public observer, client and contractor to see which values each party can decrypt.
- **BSC Testnet (live):** connect a wallet and read the public state of a deployed QuietMilestone.

## BSC testnet deployment

```bash
npx hardhat build
DEPLOYER_PRIVATE_KEY=0x... CONTRACTOR_ADDRESS=0x... node scripts/deploy-bsc-testnet.mjs
```

Use a throwaway testnet-only key. The official faucet (https://www.bnbchain.org/en/testnet-faucet) requires a manual claim.

Status: ready to deploy. Not yet deployed because the throwaway deployer has 0 tBNB and the faucet requires a manual claim.

## Submission draft

[HackQuest submission text](docs/hackquest-submission-draft.md) describes the project and lists the items still needed before submission.

## License

BSD-3-Clause-Clear (template) — see LICENSE.

## Demo walkthrough tests

Run node --experimental-vm-modules --test web/walkthrough.test.mjs to test the browser walkthrough without a wallet. The guided scenarios show an underfunded payout and a cancellation refund.
