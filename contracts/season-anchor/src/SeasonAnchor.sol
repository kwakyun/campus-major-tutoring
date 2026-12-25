// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title SeasonAnchor
 * @notice 전공한시간(Campus Major Tutoring) 시즌 활동 배지 머클루트 온체인 앵커 컨트랙트.
 * @dev
 * - 업그레이드 프록시 없음(immutable 배포)
 * - 토큰 보관 및 ETH 수령 없음(receive/fallback 없음)
 * - PII 0: 온체인에는 uint16 seasonId, bytes32 merkleRoot, bytes32 policyHash, uint32 totalEligible, uint64 anchoredAt만 기록
 * - 권한 분리: 경량 AccessControl(DEFAULT_ADMIN_ROLE, SEASON_ADMIN_ROLE) + Pausable
 */
contract SeasonAnchor {
    bytes32 public constant DEFAULT_ADMIN_ROLE = 0x00;
    bytes32 public constant SEASON_ADMIN_ROLE = keccak256("SEASON_ADMIN");

    struct AnchorRecord {
        bytes32 merkleRoot;
        bytes32 policyHash;
        uint32 totalEligible;
        uint64 anchoredAt;
    }

    mapping(bytes32 => mapping(address => bool)) private _roles;
    mapping(uint16 => AnchorRecord) private _anchors;
    bool private _paused;

    event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender);
    event RoleRevoked(bytes32 indexed role, address indexed account, address indexed sender);
    event Paused(address account);
    event Unpaused(address account);
    event SeasonAnchored(
        uint16 indexed seasonId,
        bytes32 indexed merkleRoot,
        bytes32 indexed policyHash,
        uint32 totalEligible,
        uint64 anchoredAt,
        address committer
    );

    error Unauthorized(bytes32 requiredRole, address account);
    error ContractPaused();
    error ContractNotPaused();
    error ZeroAddress();
    error InvalidSeasonId();
    error InvalidMerkleRoot();
    error InvalidPolicyHash();
    error SeasonAlreadyAnchored(uint16 seasonId);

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
        _grantRole(SEASON_ADMIN_ROLE, initialAdmin);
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

    function pause() external onlyRole(SEASON_ADMIN_ROLE) {
        if (_paused) {
            revert ContractPaused();
        }
        _paused = true;
        emit Paused(msg.sender);
    }

    function unpause() external onlyRole(SEASON_ADMIN_ROLE) {
        if (!_paused) {
            revert ContractNotPaused();
        }
        _paused = false;
        emit Unpaused(msg.sender);
    }

    // -------------------------------------------------------------------------
    // Season Merkle Root Anchoring & Verification
    // -------------------------------------------------------------------------

    /**
     * @notice 시즌 머클루트와 정책 해시를 불변(1회 한정) 커밋한다.
     * @dev 동일 seasonId에 대한 중복 커밋은 SeasonAlreadyAnchored로 revert한다.
     */
    function commitSeason(
        uint16 seasonId,
        bytes32 merkleRoot,
        bytes32 policyHash,
        uint32 totalEligible
    ) external onlyRole(SEASON_ADMIN_ROLE) whenNotPaused {
        if (seasonId == 0) {
            revert InvalidSeasonId();
        }
        if (merkleRoot == bytes32(0)) {
            revert InvalidMerkleRoot();
        }
        if (policyHash == bytes32(0)) {
            revert InvalidPolicyHash();
        }
        if (_anchors[seasonId].anchoredAt != 0) {
            revert SeasonAlreadyAnchored(seasonId);
        }

        uint64 ts = uint64(block.timestamp);
        _anchors[seasonId] = AnchorRecord({
            merkleRoot: merkleRoot,
            policyHash: policyHash,
            totalEligible: totalEligible,
            anchoredAt: ts
        });

        emit SeasonAnchored(seasonId, merkleRoot, policyHash, totalEligible, ts, msg.sender);
    }

    function anchored(uint16 seasonId)
        external
        view
        returns (bytes32 merkleRoot, bytes32 policyHash, uint32 totalEligible, uint64 anchoredAt)
    {
        AnchorRecord memory rec = _anchors[seasonId];
        return (rec.merkleRoot, rec.policyHash, rec.totalEligible, rec.anchoredAt);
    }

    function isAnchored(uint16 seasonId) external view returns (bool) {
        return _anchors[seasonId].anchoredAt != 0;
    }

    /**
     * @notice 오프체인 viem과 동일한 리프 계산 헬퍼: keccak256(abi.encode(uint16, bytes32, uint8)).
     */
    function computeLeaf(uint16 seasonId, bytes32 tutorPseudoId, uint8 tierCode)
        external
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(seasonId, tutorPseudoId, tierCode));
    }

    /**
     * @notice Sorted-pair keccak256 머클 증명 검증.
     */
    function verifyProof(uint16 seasonId, bytes32 leaf, bytes32[] calldata proof)
        external
        view
        returns (bool)
    {
        AnchorRecord memory rec = _anchors[seasonId];
        if (rec.anchoredAt == 0 || rec.merkleRoot == bytes32(0)) {
            return false;
        }

        bytes32 computed = leaf;
        uint256 len = proof.length;
        for (uint256 i = 0; i < len; ) {
            bytes32 sibling = proof[i];
            if (computed <= sibling) {
                computed = keccak256(abi.encodePacked(computed, sibling));
            } else {
                computed = keccak256(abi.encodePacked(sibling, computed));
            }
            unchecked {
                ++i;
            }
        }

        return computed == rec.merkleRoot;
    }
}
