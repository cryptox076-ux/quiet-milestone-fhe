# QuietMilestone demo video script (about 3 minutes)

Draft, 2026-12-28. Not recorded yet. Target length: 2:45–3:00.
Demo: https://cryptox076-ux.github.io/quiet-milestone-fhe/
Repo: https://github.com/cryptox076-ux/quiet-milestone-fhe

Record the browser at 1280x800 or larger. Narration can be English voice-over or English subtitles.
Lines marked [after deployment] need the BSC testnet deployment; until then, show the test output instead.

## 0:00–0:20 · Problem

Screen: demo landing page, title QuietMilestone.

> When a homeowner pays a renovation contractor in stages, a normal on-chain escrow shows everyone the deposit, each stage price and each payout. Even a failed payment can reveal whether the escrow had enough money. QuietMilestone keeps the progress public and the amounts encrypted with Zama FHE on BNB Chain.

## 0:20–0:40 · What is public and what is private

Screen: scroll to "Why this is different from a plain escrow".

> Milestone amounts, the escrowed balance, and the released and refunded totals are FHE ciphertexts. Only the client and the contractor can decrypt what they are allowed to see. The milestone count, each milestone status, the cancelled flag and the two addresses stay public, so anyone can follow progress.

## 0:40–1:10 · Create and fund

Screen: Walkthrough tab. View as: Public observer. Add encrypted milestone 300, add a second milestone 500. Fund 1000.

> The client creates two milestones, 300 and 500, and funds the escrow with 1,000 confidential tokens. As a public observer, every amount is a ciphertext handle. The log shows that funding happened, not how much.

Screen: switch View as to Client.

> The client can decrypt the escrow balance and sees 1,000.

## 1:10–1:30 · Stranger deposit

Screen: View as Public observer. Click "Stranger tries to deposit 400".

> Someone who is not the client tries to deposit. The tokens are sent straight back in the same transaction, and the escrow balance does not change.

## 1:30–2:05 · Deliver, approve, silent shortfall

Screen: select milestone 0, Submit, then Approve. Then select milestone 1, Submit, Approve.

> The contractor submits the first stage and the client approves it. The escrow releases the milestone amount to the contractor with an encrypted transfer.
> The second stage is 500, but less may be left in escrow. Approval computes the minimum of the milestone and the escrowed balance with FHE.select. If the escrow is short, it pays what is there and still succeeds. There is no revert, so an observer cannot learn that the balance was insufficient.

Screen: View as Contractor, show released total; switch to Public observer, show handles.

## 2:05–2:25 · Cancel and refund

Screen: Reset walkthrough if needed, fund, approve one milestone, then "Cancel & refund unreleased funds".

> If the project stops, the client cancels. Whatever is still unreleased goes back to the client as an encrypted transfer. Later deposits are returned, and submit or approve are rejected because the cancelled flag is public.

## 2:25–2:45 · Evidence

Screen: terminal with `npx hardhat test` result, then the BSC testnet tab.

> The contract holds real ERC-7984 confidential tokens through the confidentialTransferAndCall callback. Fourteen Hardhat tests cover the happy path, silent caps, stranger deposits, refunds, access control and decryption permissions.
> [after deployment] On BSC testnet the escrow uses the official cUSDCMock token. This is the deployed contract address, and the live tab reads its public state.

## 2:45–3:00 · Close

Screen: repo URL and demo URL.

> QuietMilestone: staged payments where progress is public and prices stay private. Code and demo links are in the description.
