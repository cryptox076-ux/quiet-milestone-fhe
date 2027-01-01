# QuietMilestone demo video script (about 3 minutes)

Draft, updated 2027-01-01. A two-minute captioned draft of the browser simulation is available in [quiet-milestone-demo-draft.mp4](quiet-milestone-demo-draft.mp4). The final recording script below targets 2:45–3:00.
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

Screen: Walkthrough tab. Set View as to Client. Add encrypted milestone 300, add a second milestone 500, and fund 1000. Switch to Public observer.

> The client creates two milestones, 300 and 500, and funds the escrow with 1,000 confidential tokens. Switching to a public observer hides those amounts in both the balances and the transaction log. The log shows that funding happened, not how much.

Screen: switch View as to Client.

> The client can decrypt the escrow balance and sees 1,000.

## 1:10–1:30 · Stranger deposit

Screen: View as Public observer. Click "Stranger tries to deposit 400".

> Someone who is not the client tries to deposit. The tokens are sent straight back in the same transaction, and the escrow balance does not change.

## 1:30–2:05 · Deliver, approve, silent shortfall

Screen: click "Run underfunded escrow scenario". Show the two Released milestones while viewing as Public observer. Then switch to Client, then Contractor, then Public observer.

> This scenario creates milestones for 300 and 500, but funds only 600. Both milestones are released successfully. A public observer sees the same Released status and cannot tell from the log whether either payment was capped.
> The client and the contractor can see that the releases were 300 and 300. Only the client can also see the remaining escrow balance. Switching back hides these details again.

## 2:05–2:25 · Cancel and refund

Screen: click "Run cancellation and refund scenario", then switch to Client.

> If the project stops, the client cancels. Here the client funded 1,000 and released 300 to the contractor, so 700 returns to the client. The released payment stays with the contractor. Later deposits are returned, and no further milestone can be submitted or approved.

## 2:25–2:45 · Evidence

Screen: terminal with `npx hardhat test` result, then the BSC testnet tab.

> The contract holds real ERC-7984 confidential tokens through the confidentialTransferAndCall callback. Hardhat tests cover the happy path, silent caps, stranger deposits, refunds, access control and decryption permissions, and separate browser-simulation tests check what each viewer sees in the demo.
> [after deployment] On BSC testnet the escrow uses the official cUSDCMock token. This is the deployed contract address, and the live tab reads its public state.

## 2:45–3:00 · Close

Screen: repo URL and demo URL.

> QuietMilestone: staged payments where progress is public and prices stay private. Code and demo links are in the description.
