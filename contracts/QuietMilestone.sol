// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, ebool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";

/// @title QuietMilestone
/// @notice Confidential milestone escrow that custodies a real ERC-7984 confidential token
///         (for example cUSDCMock on BNB Chain testnet).
/// @dev Privacy model:
///      - Milestone amounts, the escrowed token balance, released totals and refunded totals are encrypted (euint64).
///      - Funding happens through ERC-7984 `confidentialTransferAndCall`; the escrow credits the amount the token
///        actually moved (which is 0 if the payer lacked funds), so a failed funding never reverts on a balance.
///      - Approving a milestone releases min(milestone amount, escrowed balance) with FHE.select, so an
///        underfunded approval does not revert and does not leak whether the escrow covered the milestone.
///      - Cancelling refunds the whole remaining escrowed balance to the client with an encrypted transfer.
///      - Only milestone status, the cancelled flag and the parties' addresses are public.
contract QuietMilestone is ZamaMultiChainConfig, IERC7984Receiver {
    enum Status {
        Open,
        Submitted,
        Released
    }

    struct Milestone {
        euint64 amount;
        Status status;
    }

    IERC7984 public immutable token;
    address public immutable client;
    address public immutable contractor;

    bool public cancelled;

    euint64 private _escrowed;
    euint64 private _releasedToContractor;
    euint64 private _refundedToClient;
    Milestone[] private _milestones;

    event Funded(address indexed from);
    event FundingReturned(address indexed from);
    event MilestoneAdded(uint256 indexed id);
    event MilestoneSubmitted(uint256 indexed id);
    event MilestoneReleased(uint256 indexed id);
    event Cancelled(address indexed client);

    error NotClient();
    error NotContractor();
    error BadContractor();
    error BadStatus();
    error BadToken();
    error IsCancelled();
    error UnknownMilestone();

    constructor(IERC7984 token_, address contractor_) {
        if (address(token_) == address(0)) revert BadToken();
        if (contractor_ == address(0) || contractor_ == msg.sender) revert BadContractor();
        token = token_;
        client = msg.sender;
        contractor = contractor_;
        _escrowed = FHE.asEuint64(0);
        _releasedToContractor = FHE.asEuint64(0);
        _refundedToClient = FHE.asEuint64(0);
        FHE.allowThis(_escrowed);
        FHE.allowThis(_releasedToContractor);
        FHE.allowThis(_refundedToClient);
        FHE.allow(_escrowed, client);
        FHE.allow(_releasedToContractor, client);
        FHE.allow(_releasedToContractor, contractor);
        FHE.allow(_refundedToClient, client);
    }

    function milestoneCount() external view returns (uint256) {
        return _milestones.length;
    }

    function statusOf(uint256 id) external view returns (Status) {
        if (id >= _milestones.length) revert UnknownMilestone();
        return _milestones[id].status;
    }

    /// @notice Client records an encrypted milestone amount. Client and contractor can decrypt it.
    function addMilestone(externalEuint64 encAmount, bytes calldata proof) external returns (uint256 id) {
        if (msg.sender != client) revert NotClient();
        if (cancelled) revert IsCancelled();
        euint64 amount = FHE.fromExternal(encAmount, proof);
        id = _milestones.length;
        _milestones.push(Milestone({amount: amount, status: Status.Open}));
        FHE.allowThis(amount);
        FHE.allow(amount, client);
        FHE.allow(amount, contractor);
        emit MilestoneAdded(id);
    }

    /// @notice ERC-7984 callback used to fund the escrow.
    /// @dev The client funds by calling `token.confidentialTransferAndCall(escrow, encAmount, proof, "")`.
    ///      Deposits from anyone other than the client, or deposits after cancellation, are sent back to the
    ///      sender in the same transaction. The return decision is based only on public data (sender, cancelled),
    ///      never on the encrypted amount.
    function onConfidentialTransferReceived(
        address,
        address from,
        euint64 amount,
        bytes calldata
    ) external returns (bytes4) {
        if (msg.sender != address(token)) revert BadToken();

        if (from != client || cancelled) {
            FHE.allowTransient(amount, address(token));
            token.confidentialTransfer(from, externalEuint64.wrap(euint64.unwrap(amount)), "");
            emit FundingReturned(from);
            return IERC7984Receiver.onConfidentialTransferReceived.selector;
        }

        _escrowed = FHE.add(_escrowed, amount);
        FHE.allowThis(_escrowed);
        FHE.allow(_escrowed, client);
        emit Funded(from);
        return IERC7984Receiver.onConfidentialTransferReceived.selector;
    }

    /// @notice Contractor marks a milestone as delivered.
    function submit(uint256 id) external {
        if (msg.sender != contractor) revert NotContractor();
        if (cancelled) revert IsCancelled();
        if (id >= _milestones.length) revert UnknownMilestone();
        if (_milestones[id].status != Status.Open) revert BadStatus();
        _milestones[id].status = Status.Submitted;
        emit MilestoneSubmitted(id);
    }

    /// @notice Client approves a submitted milestone and releases confidential tokens to the contractor.
    /// @dev Releases min(milestone amount, escrowed balance). The milestone is marked Released even when the
    ///      payout was capped, and the cap is only visible to parties allowed to decrypt the balances.
    function approve(uint256 id) external {
        if (msg.sender != client) revert NotClient();
        if (cancelled) revert IsCancelled();
        if (id >= _milestones.length) revert UnknownMilestone();
        if (_milestones[id].status != Status.Submitted) revert BadStatus();

        euint64 amount = _milestones[id].amount;
        ebool enough = FHE.le(amount, _escrowed);
        euint64 payout = FHE.select(enough, amount, _escrowed);

        _escrowed = FHE.sub(_escrowed, payout);
        _releasedToContractor = FHE.add(_releasedToContractor, payout);
        _milestones[id].status = Status.Released;

        FHE.allowThis(_escrowed);
        FHE.allow(_escrowed, client);
        FHE.allowThis(_releasedToContractor);
        FHE.allow(_releasedToContractor, client);
        FHE.allow(_releasedToContractor, contractor);

        _pay(contractor, payout);
        emit MilestoneReleased(id);
    }

    /// @notice Client cancels the project. Every unreleased escrowed token is refunded to the client.
    /// @dev The refund amount is encrypted; the transaction succeeds whether or not anything is left to refund.
    function cancel() external {
        if (msg.sender != client) revert NotClient();
        if (cancelled) revert IsCancelled();
        cancelled = true;

        euint64 refund = _escrowed;
        _escrowed = FHE.asEuint64(0);
        _refundedToClient = FHE.add(_refundedToClient, refund);

        FHE.allowThis(_escrowed);
        FHE.allow(_escrowed, client);
        FHE.allowThis(_refundedToClient);
        FHE.allow(_refundedToClient, client);

        _pay(client, refund);
        emit Cancelled(client);
    }

    function escrowBalance() external view returns (euint64) {
        return _escrowed;
    }

    function contractorBalance() external view returns (euint64) {
        return _releasedToContractor;
    }

    function refundedToClient() external view returns (euint64) {
        return _refundedToClient;
    }

    function milestoneAmount(uint256 id) external view returns (euint64) {
        if (id >= _milestones.length) revert UnknownMilestone();
        return _milestones[id].amount;
    }

    /// @dev Transfers an encrypted amount held by this contract. The token itself caps the transfer silently
    ///      if the contract's token balance were ever lower, so this never reverts on a balance.
    function _pay(address to, euint64 amount) private {
        FHE.allowThis(amount);
        FHE.allowTransient(amount, address(token));
        token.confidentialTransfer(to, externalEuint64.wrap(euint64.unwrap(amount)), "");
    }
}
