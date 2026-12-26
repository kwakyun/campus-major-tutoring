// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {CompletionRegistry} from "../src/CompletionRegistry.sol";

interface Vm {
    function envUint(string calldata name) external view returns (uint256);
    function envAddress(string calldata name) external view returns (address);
    function startBroadcast(uint256 privateKey) external;
    function stopBroadcast() external;
}

/**
 * @title DeployCompletionRegistry
 * @notice Base Sepolia(chainId=84532) 전용 배포 스크립트.
 * @dev
 * - Base 메인넷(chainId=8453) 및 기타 체인은 즉시 revert한다.
 * - 개인키와 관리자 주소는 오직 환경변수에서만 읽는다.
 * - 실행은 반드시 사람이 docs/operations/completion-anchor-runbook.md 절차에 따라 수행한다.
 */
contract DeployCompletionRegistry {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    uint256 public constant BASE_SEPOLIA_CHAIN_ID = 84532;
    uint256 public constant BASE_MAINNET_CHAIN_ID = 8453;

    error MainnetDeploymentForbidden();
    error UnsupportedChainId(uint256 chainId);

    function run() external returns (CompletionRegistry deployed) {
        if (block.chainid == BASE_MAINNET_CHAIN_ID) {
            revert MainnetDeploymentForbidden();
        }
        if (block.chainid != BASE_SEPOLIA_CHAIN_ID) {
            revert UnsupportedChainId(block.chainid);
        }

        uint256 deployerPrivateKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address anchorAdmin = vm.envAddress("COMPLETION_ANCHOR_ADMIN_ADDRESS");

        vm.startBroadcast(deployerPrivateKey);
        deployed = new CompletionRegistry(anchorAdmin);
        vm.stopBroadcast();
    }
}
