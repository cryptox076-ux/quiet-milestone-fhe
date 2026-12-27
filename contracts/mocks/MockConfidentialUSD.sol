// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @title MockConfidentialUSD
/// @notice Test/demo ERC-7984 confidential token with an open faucet mint.
/// @dev On BNB Chain testnet the real target token is cUSDCMock
///      (0xbD875FBC6048461f703691793049Da082CeF9e78), which implements the same ERC-7984 interface.
contract MockConfidentialUSD is ERC7984, ZamaMultiChainConfig {
    constructor() ERC7984("Mock Confidential USD", "cUSDMock") {}

    /// @notice Mints a public faucet amount of confidential tokens to the caller.
    function faucet(uint64 amount) external {
        euint64 minted = _mint(msg.sender, msg.sender, FHE.asEuint64(amount), bytes32(0));
        FHE.allow(minted, msg.sender);
    }
}
