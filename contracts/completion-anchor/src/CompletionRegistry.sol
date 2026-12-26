// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title CompletionRegistry
 * @notice 전공한시간(Campus Major Tutoring) Base L2 하이브리드 수업 완료 증명 레지스트리.
 * @dev
 * - 업그레이드 프록시 없음(immutable 배포)
 * - 토큰 보관 및 ETH 수령 없음(receive/fallback 없음)
 * - PII 0: 온체인에는 양측 완료 확인 시 생성된 bytes32 leafHash와 uint64 anchoredAt만 기록
 * - 권한 분리: 경량 AccessControl(DEFAULT_ADMIN_ROLE, ANCHOR_OPERATOR_ROLE) + Pausable
 */
contract CompletionRegistry {
    bytes32 public constant DEFAULT_ADMIN_ROLE = 0x00;
    bytes32 public constant ANCHOR_OPERATOR_ROLE = keccak256("ANCHOR_OPERATOR");

    mapping(bytes32 => mapping(address => bool)) private _roles;
    mapping(bytes32 => uint64) private _anchoredAt;
    bool private _paused;

    event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender);
    event RoleRevoked(bytes32 indexed role, address indexed account, address indexed sender);
    event Paused(address account);
    event Unpaused(address account);
    event CompletionAnchored(
        bytes32 indexed leafHash,
        uint64 anchoredAt,
        address indexed operator
    );

    error Unauthorized(bytes32 requiredRole, address account);
    error ContractPaused();
    error ContractNotPaused();
    error ZeroAddress();
    error InvalidLeafHash();
    error LeafAlreadyAnchored(bytes32 leafHash);

    modifier onlyRole(bytes32 role) {
        if (!_roles[role][msg.sender]) {
            revert Unauthorized(role, msg.sender);
        }
        _;
    }

    modifier whenNotPaused() {
        if (_paused) {
            revert ContractPaused();
        }
        _;
    }

    constructor(address initialAdmin) {
        if (initialAdmin == address(0)) {
            revert ZeroAddress();
        }
        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        _grantRole(ANCHOR_OPERATOR_ROLE, initialAdmin);
    }

    // -------------------------------------------------------------------------
    // AccessControl (경량 자급자족 구현)
    // -------------------------------------------------------------------------

    function hasRole(bytes32 role, address account) public view returns (bool) {
        return _roles[role][account];
    }

    function grantRole(bytes32 role, address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (account == address(0)) {
            revert ZeroAddress();
        }
        _grantRole(role, account);
    }

    function revokeRole(bytes32 role, address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (_roles[role][account]) {
            _roles[role][account] = false;
            emit RoleRevoked(role, account, msg.sender);
        }
    }

    function _grantRole(bytes32 role, address account) internal {
        if (!_roles[role][account]) {
            _roles[role][account] = true;
            emit RoleGranted(role, account, msg.sender);
        }
    }

    // -------------------------------------------------------------------------
    // Pausable (긴급 중지)
    // -------------------------------------------------------------------------

    function paused() external view returns (bool) {
        return _paused;
    }

    function pause() external onlyRole(ANCHOR_OPERATOR_ROLE) {
        if (_paused) {
            revert ContractPaused();
        }
        _paused = true;
        emit Paused(msg.sender);
    }

    function unpause() external onlyRole(ANCHOR_OPERATOR_ROLE) {
        if (!_paused) {
            revert ContractNotPaused();
        }
        _paused = false;
        emit Unpaused(msg.sender);
    }

    // -------------------------------------------------------------------------
    // Completion Leaf Anchoring & Verification
    // -------------------------------------------------------------------------

    /**
     * @notice 양측 완료 확인 시 산출된 완료 증명 leafHash를 불변(1회 한정) 앵커한다.
     * @dev 동일 leafHash 중복 앵커는 LeafAlreadyAnchored로 revert한다.
     */
    function anchor(bytes32 leafHash) external onlyRole(ANCHOR_OPERATOR_ROLE) whenNotPaused {
        if (leafHash == bytes32(0)) {
            revert InvalidLeafHash();
        }
        if (_anchoredAt[leafHash] != 0) {
            revert LeafAlreadyAnchored(leafHash);
        }

        uint64 ts = uint64(block.timestamp);
        _anchoredAt[leafHash] = ts;

        emit CompletionAnchored(leafHash, ts, msg.sender);
    }

    function isAnchored(bytes32 leafHash) external view returns (bool) {
        return _anchoredAt[leafHash] != 0;
    }

    function anchoredAt(bytes32 leafHash) external view returns (uint64) {
        return _anchoredAt[leafHash];
    }
}
