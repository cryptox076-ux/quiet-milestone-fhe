# HackQuest submission draft

Status: **draft, not submitted**. Prepared on 2026-12-29; updated on 2027-01-01.
Event: BNB Chain Privacy Hackathon, Zama Track.
Items in square brackets must be completed or confirmed before submission.

## Project name

QuietMilestone

## One-line summary

Confidential milestone escrow on BNB Chain: clients and contractors see each stage's progress, while Zama FHE keeps every payment amount private.

## Problem

A homeowner who pays a contractor in stages should be able to use an on-chain escrow without publishing the renovation budget. A transparent token escrow exposes every deposit and payout. It can also reveal a shortfall when a payment reverts because the escrow balance is too low.

## Solution

QuietMilestone holds confidential ERC-7984 tokens and releases them as stages are approved.

1. The client creates milestones with encrypted amounts and funds the escrow with `confidentialTransferAndCall`. The escrow credits exactly the amount that was transferred.
2. The contractor submits a completed milestone.
3. The client approves it. The contract computes the payment as `min(milestone amount, escrowed balance)` with Zama FHE. If the escrow is short, the transaction still succeeds and does not reveal the shortfall through a revert.
4. The client can cancel and receive the remaining encrypted balance back.
5. Deposits from anyone other than the client, and deposits after cancellation, are returned to the sender.

## What is public and what is private

| Public                                                                                    | Encrypted                                                                            |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Party addresses, number of milestones, milestone status, cancellation, transaction timing | Milestone amounts, escrowed balance, total released, total refunded, wallet balances |

Both parties can decrypt milestone amounts and the total released. Only the client can decrypt the escrowed balance and the refunded total.

## Technology

- BNB Smart Chain testnet (chain ID 97), target token cUSDCMock (ERC-7984)
- Zama FHEVM, `@fhevm/solidity` 0.14
- OpenZeppelin Confidential Contracts
- Hardhat tests with the FHEVM mock coprocessor
- Vite web demo with a no-wallet walkthrough and a read-only BSC testnet panel

## Verification

The local test suite has 14 tests covering funding, approval, silent shortfall capping, returned deposits, cancellation and refunds, access control, milestone state rules, and decryption permissions.

## Demo walkthrough

The browser demo includes two repeatable guided scenarios: an underfunded escrow that still releases both milestones, and a cancellation that refunds the remaining balance. Switching between Public observer, Client and Contractor also updates the transaction log. Six automated tests in web/walkthrough.test.mjs check these views, the guided scenarios, reset behavior and failed live reads.

## Links and addresses

- Repository: https://github.com/cryptox076-ux/quiet-milestone-fhe
- Web demo: https://cryptox076-ux.github.io/quiet-milestone-fhe/
- BSC testnet contract: [not yet deployed; deployer wallet needs BSC testnet tBNB from a faucet; add the address, deployment transaction, and BscScan link after deployment]
- Token: cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78`
- Demo video: [add public video URL before final submission]. A two-minute draft with English captions and no audio is available in [docs/quiet-milestone-demo-draft.mp4](quiet-milestone-demo-draft.mp4). It shows the browser simulation only and should be updated after testnet deployment. Script: docs/demo-video-script.md.
- X post: [add URL after the author confirms and publishes it]

## Verification on 2027-01-01

All 14 Hardhat contract tests and all 6 browser-walkthrough tests passed. The BSC testnet deployment had not yet taken place.

## Current limitations and next steps

- The online walkthrough simulates the escrow rules in the browser. The current live panel only reads public contract state.
- Each contract instance represents one client and one contractor.
- Next steps: deploy to BSC testnet, record a transaction walkthrough, and add wallet-based funding, approval, and decryption to the web demo.

## AI assistance

The project and this text were prepared with AI assistance.

## Draft announcement

> Building QuietMilestone for the BNB Chain Privacy Hackathon (Zama Track): milestone escrow for staged work, with encrypted deposits, payments, and refunds using Zama FHE and ERC-7984 tokens. Try the walkthrough: https://cryptox076-ux.github.io/quiet-milestone-fhe/

## Checklist before final submission

- [ ] Deploy the escrow to BSC testnet and add its contract address and BscScan link here and to the demo page.
- [ ] Update the demo video with the deployed contract and publish it at a public URL.
- [ ] Obtain the author's confirmation before registering or submitting on HackQuest.
- [ ] Publish any announcement only after the author confirms it.
