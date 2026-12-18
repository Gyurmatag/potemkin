// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Test stand-in for EURC (6 decimals) built on OpenZeppelin's ERC20. Tests only.
contract MockEURC is ERC20 {
    constructor() ERC20("EURC (test)", "EURC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @notice A token whose transfer and transferFrom return false instead of reverting, to prove that
/// the vault uses SafeERC20 and never treats a `false` return as success. Tests only.
contract FalseReturnToken {
    mapping(address => uint256) public balanceOf;

    function transfer(address, uint256) external pure returns (bool) {
        return false;
    }

    function transferFrom(address, address, uint256) external pure returns (bool) {
        return false;
    }
}
