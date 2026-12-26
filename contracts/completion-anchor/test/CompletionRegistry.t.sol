// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {CompletionRegistry} from "../src/CompletionRegistry.sol";
import {DeployCompletionRegistry} from "../script/Deploy.s.sol";

interface Vm {
    function prank(address msgSender) external;
    function expectRevert(bytes calldata revertData) external;
    function expectEmit(bool checkTopic1, bool checkTopic2, bool checkTopic3, bool checkData) external;
    function warp(uint256 newTimestamp) external;
    function deal(address account, uint256 newBalance) external;
    function chainId(uint256 newChainId) external;
    function assume(bool condition) external pure;
}

/**
 * @title CompletionRegistryTest
 * @notice 외부 submodule(forge-std) 없이 오프라인 실행 가능한 Foundry 테스트 스위트.
 */
contract CompletionRegistryTest {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address internal constant ADMIN = address(0xA11CE);
    address internal constant OPERATOR = address(0xB0B);
    address internal constant ATTACKER = address(0xBAD);

    CompletionRegistry internal registry;

    event CompletionAnchored(
        bytes32 indexed leafHash,
        uint64 anchoredAt,
        address indexed operator
    );

    function setUp() public {
        vm.warp(1_800_000_000);
        registry = new CompletionRegistry(ADMIN);
    }

    function test_AnchorSuccessAndEmitsEvent() public {
        bytes32 leaf = keccak256("cmt-completion-v1|bk-1|2026-12-26T10:00:00.000Z|0xaa|0xbb");

        vm.expectEmit(true, true, false, true);
        emit CompletionAnchored(leaf, uint64(block.timestamp), ADMIN);

        vm.prank(ADMIN);
        registry.anchor(leaf);

        require(registry.isAnchored(leaf), "leaf should be anchored");
        require(registry.anchoredAt(leaf) == uint64(block.timestamp), "timestamp mismatch");
    }

    function test_RevertWhenUnauthorizedAnchor() public {
        bytes32 leaf = keccak256("unauthorized-leaf");
        bytes32 role = registry.ANCHOR_OPERATOR_ROLE();

        vm.expectRevert(abi.encodeWithSelector(CompletionRegistry.Unauthorized.selector, role, ATTACKER));
        vm.prank(ATTACKER);
        registry.anchor(leaf);
    }

    function test_RevertWhenZeroLeafHash() public {
        vm.expectRevert(abi.encodeWithSelector(CompletionRegistry.InvalidLeafHash.selector));
        vm.prank(ADMIN);
        registry.anchor(bytes32(0));
    }

    function test_RevertWhenDuplicateAnchor() public {
        bytes32 leaf = keccak256("duplicate-leaf");

        vm.prank(ADMIN);
        registry.anchor(leaf);

        vm.expectRevert(abi.encodeWithSelector(CompletionRegistry.LeafAlreadyAnchored.selector, leaf));
        vm.prank(ADMIN);
        registry.anchor(leaf);
    }

    function test_PauseBlocksAnchorAndUnpauseRestores() public {
        bytes32 leaf = keccak256("paused-leaf");

        vm.prank(ADMIN);
        registry.pause();
        require(registry.paused(), "should be paused");

        vm.expectRevert(abi.encodeWithSelector(CompletionRegistry.ContractPaused.selector));
        vm.prank(ADMIN);
        registry.anchor(leaf);

        vm.prank(ADMIN);
        registry.unpause();
        require(!registry.paused(), "should be unpaused");

        vm.prank(ADMIN);
        registry.anchor(leaf);
        require(registry.isAnchored(leaf), "should anchor after unpause");
    }

    function test_RoleGrantAndRevoke() public {
        bytes32 opRole = registry.ANCHOR_OPERATOR_ROLE();
        bytes32 leaf1 = keccak256("op-leaf-1");
        bytes32 leaf2 = keccak256("op-leaf-2");

        vm.prank(ADMIN);
        registry.grantRole(opRole, OPERATOR);
        require(registry.hasRole(opRole, OPERATOR), "operator should have role");

        vm.prank(OPERATOR);
        registry.anchor(leaf1);
        require(registry.isAnchored(leaf1), "operator anchor should succeed");

        vm.prank(ADMIN);
        registry.revokeRole(opRole, OPERATOR);
        require(!registry.hasRole(opRole, OPERATOR), "operator role should be revoked");

        vm.expectRevert(abi.encodeWithSelector(CompletionRegistry.Unauthorized.selector, opRole, OPERATOR));
        vm.prank(OPERATOR);
        registry.anchor(leaf2);
    }

    function test_RejectsEthTransfers() public {
        vm.deal(ADMIN, 1 ether);
        vm.prank(ADMIN);
        (bool ok, ) = address(registry).call{value: 0.1 ether}("");
        require(!ok, "contract must not accept ETH");
        require(address(registry).balance == 0, "balance must remain 0");
    }

    function test_DeployScriptRevertsOnBaseMainnet() public {
        DeployCompletionRegistry deployer = new DeployCompletionRegistry();
        vm.chainId(8453);
        vm.expectRevert(abi.encodeWithSelector(DeployCompletionRegistry.MainnetDeploymentForbidden.selector));
        deployer.run();
    }

    function test_DeployScriptRevertsOnUnknownChain() public {
        DeployCompletionRegistry deployer = new DeployCompletionRegistry();
        vm.chainId(1);
        vm.expectRevert(abi.encodeWithSelector(DeployCompletionRegistry.UnsupportedChainId.selector, 1));
        deployer.run();
    }

    function testFuzz_AnchorAnyNonZeroLeaf(bytes32 leaf) public {
        vm.assume(leaf != bytes32(0));
        vm.prank(ADMIN);
        registry.anchor(leaf);
        require(registry.isAnchored(leaf), "fuzz leaf must be anchored");
        require(registry.anchoredAt(leaf) == uint64(block.timestamp), "fuzz timestamp mismatch");
    }
}
