// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {SeasonSbt} from "../src/SeasonSbt.sol";

interface Vm {
    function envUint(string calldata name) external view returns (uint256);
    function envAddress(string calldata name) external view returns (address);
    function startBroadcast(uint256 privateKey) external;
    function stopBroadcast() external;
}

/**
 * @title DeploySeasonSbt
 * @notice Base Sepolia(chainId=84532) 및 로컬 Anvil(chainId=31337) 전용 배포 스크립트.
 * @dev
 * - Base 메인넷(chainId=8453)은 MainnetDeploymentForbidden()으로 즉시 revert한다.
 * - 그 외 미지원 체인은 UnsupportedChainId(chainId)로 revert한다.
 * - 개인키와 주소는 오직 환경변수(DEPLOYER_PRIVATE_KEY, SEASON_ADMIN_ADDRESS,
 *   REVOKER_ADMIN_ADDRESS, SEASON_ANCHOR_ADDRESS)에서만 읽는다.
 */
contract DeploySeasonSbt {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    uint256 public constant BASE_SEPOLIA_CHAIN_ID = 84532;
    uint256 public constant LOCAL_ANVIL_CHAIN_ID = 31337;
    uint256 public constant BASE_MAINNET_CHAIN_ID = 8453;

    error MainnetDeploymentForbidden();
    error UnsupportedChainId(uint256 chainId);

    function run() external returns (SeasonSbt deployed) {
        if (block.chainid == BASE_MAINNET_CHAIN_ID) {
            revert MainnetDeploymentForbidden();
        }
        if (block.chainid != BASE_SEPOLIA_CHAIN_ID && block.chainid != LOCAL_ANVIL_CHAIN_ID) {
            revert UnsupportedChainId(block.chainid);
        }

        uint256 deployerPrivateKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address seasonAdmin = vm.envAddress("SEASON_ADMIN_ADDRESS");
        address revokerAdmin = vm.envAddress("REVOKER_ADMIN_ADDRESS");
        address seasonAnchor = vm.envAddress("SEASON_ANCHOR_ADDRESS");

        vm.startBroadcast(deployerPrivateKey);
        deployed = new SeasonSbt(seasonAdmin, revokerAdmin, seasonAnchor);
        vm.stopBroadcast();
    }
}
