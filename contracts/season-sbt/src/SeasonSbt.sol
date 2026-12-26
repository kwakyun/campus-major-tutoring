// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title ISeasonAnchor
 * @notice SeasonAnchor 컨트랙트 조회·머클 증명 검증 인터페이스.
 */
interface ISeasonAnchor {
    function anchored(uint16 seasonId)
        external
        view
        returns (bytes32 merkleRoot, bytes32 policyHash, uint32 totalEligible, uint64 anchoredAt);

    function verifyProof(uint16 seasonId, bytes32 leaf, bytes32[] calldata proof)
        external
        view
        returns (bool);
}

/**
 * @title SeasonSbt
 * @notice 전공한시간(Campus Major Tutoring) 시즌 활동 배지 ERC-5192 Soulbound Token.
 * @dev
 * - 오프라인 자급자족 구현(외부 라이브러리 의존 0, 업그레이드 프록시 없음)
 * - ERC-165(0x01ffc9a7), ERC-721(0x80ac58cd), ERC-721Metadata(0x5b5e139f), ERC-5192(0xb45a3c0e) 지원
 * - 비양도 강제: transferFrom/safeTransferFrom/approve/setApprovalForAll 전부 SoulboundNonTransferable revert
 * - 1인 1시즌 1토큰: tokenId = uint256(keccak256(abi.encode(seasonId, tutorPseudoId)))
 * - PII 0: 온체인 상태와 tokenURI에 tierCode, seasonId, policyHash, revoked만 기록
 * - ETH 수령 거부(receive/fallback 미구현)
 */
contract SeasonSbt {
    bytes4 private constant INTERFACE_ID_ERC165 = 0x01ffc9a7;
    bytes4 private constant INTERFACE_ID_ERC721 = 0x80ac58cd;
    bytes4 private constant INTERFACE_ID_ERC721_METADATA = 0x5b5e139f;
    bytes4 private constant INTERFACE_ID_ERC5192 = 0xb45a3c0e;

    bytes32 public constant DEFAULT_ADMIN_ROLE = 0x00;
    bytes32 public constant SEASON_ADMIN_ROLE = keccak256("SEASON_ADMIN");
    bytes32 public constant REVOKER_ROLE = keccak256("REVOKER");

    string private constant TOKEN_NAME = "Campus Major Tutoring Season Badge";
    string private constant TOKEN_SYMBOL = "CMTSB";
    bytes private constant BASE64_TABLE =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    bytes16 private constant HEX_DIGITS = "0123456789abcdef";

    ISeasonAnchor public immutable seasonAnchor;

    struct BadgeRecord {
        uint16 seasonId;
        uint8 tierCode;
        bytes32 policyHash;
        uint64 claimedAt;
        bool revoked;
        bytes32 revokeReasonHash;
    }

    mapping(bytes32 => mapping(address => bool)) private _roles;
    mapping(uint256 => address) private _owners;
    mapping(address => uint256) private _balances;
    mapping(uint256 => BadgeRecord) private _badges;
    bool private _paused;

    // ERC-721 Events
    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Approval(address indexed owner, address indexed approved, uint256 indexed tokenId);
    event ApprovalForAll(address indexed owner, address indexed operator, bool approved);

    // ERC-5192 Events
    event Locked(uint256 tokenId);
    event Unlocked(uint256 tokenId);

    // AccessControl & Pausable Events
    event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender);
    event RoleRevoked(bytes32 indexed role, address indexed account, address indexed sender);
    event Paused(address account);
    event Unpaused(address account);

    // Domain Events
    event SeasonBadgeClaimed(
        uint256 indexed tokenId,
        uint16 indexed seasonId,
        uint8 tierCode,
        bytes32 policyHash,
        address indexed recipient
    );
    event SeasonBadgeRevoked(
        uint256 indexed tokenId,
        bytes32 indexed reasonHash,
        address indexed revoker
    );

    // Custom Errors
    error Unauthorized(bytes32 requiredRole, address account);
    error ContractPaused();
    error ContractNotPaused();
    error ZeroAddress();
    error SoulboundNonTransferable();
    error TokenDoesNotExist(uint256 tokenId);
    error AlreadyClaimed(uint256 tokenId);
    error TokenRevoked(uint256 tokenId);
    error SeasonNotAnchored(uint16 seasonId);
    error InvalidSeasonId();
    error InvalidTutorPseudoId();
    error InvalidTierCode(uint8 tierCode);
    error InvalidMerkleProof();
    error InvalidReasonHash();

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

    constructor(address initialAdmin, address revokerAdmin, address seasonAnchorAddress) {
        if (
            initialAdmin == address(0) ||
            revokerAdmin == address(0) ||
            seasonAnchorAddress == address(0)
        ) {
            revert ZeroAddress();
        }
        seasonAnchor = ISeasonAnchor(seasonAnchorAddress);
        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        _grantRole(SEASON_ADMIN_ROLE, initialAdmin);
        _grantRole(REVOKER_ROLE, revokerAdmin);
    }

    // -------------------------------------------------------------------------
    // ERC-165
    // -------------------------------------------------------------------------

    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return
            interfaceId == INTERFACE_ID_ERC165 ||
            interfaceId == INTERFACE_ID_ERC721 ||
            interfaceId == INTERFACE_ID_ERC721_METADATA ||
            interfaceId == INTERFACE_ID_ERC5192;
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
    // Pausable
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
    // ERC-721 / ERC-721Metadata / ERC-5192
    // -------------------------------------------------------------------------

    function name() external pure returns (string memory) {
        return TOKEN_NAME;
    }

    function symbol() external pure returns (string memory) {
        return TOKEN_SYMBOL;
    }

    function balanceOf(address owner) external view returns (uint256) {
        if (owner == address(0)) {
            revert ZeroAddress();
        }
        return _balances[owner];
    }

    function ownerOf(uint256 tokenId) external view returns (address) {
        address owner = _owners[tokenId];
        if (owner == address(0)) {
            revert TokenDoesNotExist(tokenId);
        }
        return owner;
    }

    function locked(uint256 tokenId) external view returns (bool) {
        if (_owners[tokenId] == address(0)) {
            revert TokenDoesNotExist(tokenId);
        }
        return true;
    }

    function getApproved(uint256) external pure returns (address) {
        return address(0);
    }

    function isApprovedForAll(address, address) external pure returns (bool) {
        return false;
    }

    function approve(address, uint256) external pure {
        revert SoulboundNonTransferable();
    }

    function setApprovalForAll(address, bool) external pure {
        revert SoulboundNonTransferable();
    }

    function transferFrom(address, address, uint256) external pure {
        revert SoulboundNonTransferable();
    }

    function safeTransferFrom(address, address, uint256) external pure {
        revert SoulboundNonTransferable();
    }

    function safeTransferFrom(address, address, uint256, bytes calldata) external pure {
        revert SoulboundNonTransferable();
    }

    // -------------------------------------------------------------------------
    // Claim, Proof Verification, Revocation & Metadata (PII 0)
    // -------------------------------------------------------------------------

    /**
     * @notice SeasonAnchor.sol 및 오프체인 viem과 100% 동일한 리프 계산:
     *         keccak256(abi.encode(uint16 seasonId, bytes32 tutorPseudoId, uint8 tierCode)).
     */
    function computeLeaf(uint16 seasonId, bytes32 tutorPseudoId, uint8 tierCode)
        public
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(seasonId, tutorPseudoId, tierCode));
    }

    /**
     * @notice 1인 1시즌 1토큰 결정론적 tokenId:
     *         uint256(keccak256(abi.encode(uint16 seasonId, bytes32 tutorPseudoId))).
     */
    function computeTokenId(uint16 seasonId, bytes32 tutorPseudoId) public pure returns (uint256) {
        return uint256(keccak256(abi.encode(seasonId, tutorPseudoId)));
    }

    /**
     * @notice SeasonAnchor에 커밋된 머클루트를 기준으로 클레임 증명을 검증한다.
     */
    function verifyProof(
        uint16 seasonId,
        bytes32 tutorPseudoId,
        uint8 tierCode,
        bytes32[] calldata proof
    ) public view returns (bool) {
        if (seasonId == 0 || tutorPseudoId == bytes32(0) || tierCode < 1 || tierCode > 5) {
            return false;
        }
        bytes32 leaf = computeLeaf(seasonId, tutorPseudoId, tierCode);
        return seasonAnchor.verifyProof(seasonId, leaf, proof);
    }

    /**
     * @notice 앵커링된 시즌 머클 증명을 검증하고 비양도 ERC-5192 배지를 1회 발행한다.
     */
    function claim(
        uint16 seasonId,
        bytes32 tutorPseudoId,
        uint8 tierCode,
        bytes32[] calldata proof
    ) external whenNotPaused returns (uint256 tokenId) {
        if (seasonId == 0) {
            revert InvalidSeasonId();
        }
        if (tutorPseudoId == bytes32(0)) {
            revert InvalidTutorPseudoId();
        }
        if (tierCode < 1 || tierCode > 5) {
            revert InvalidTierCode(tierCode);
        }

        (, bytes32 policyHash, , uint64 anchoredAt) = seasonAnchor.anchored(seasonId);
        if (anchoredAt == 0) {
            revert SeasonNotAnchored(seasonId);
        }

        tokenId = computeTokenId(seasonId, tutorPseudoId);
        if (_badges[tokenId].revoked) {
            revert TokenRevoked(tokenId);
        }
        if (_owners[tokenId] != address(0)) {
            revert AlreadyClaimed(tokenId);
        }

        bytes32 leaf = computeLeaf(seasonId, tutorPseudoId, tierCode);
        if (!seasonAnchor.verifyProof(seasonId, leaf, proof)) {
            revert InvalidMerkleProof();
        }

        _owners[tokenId] = msg.sender;
        unchecked {
            _balances[msg.sender] += 1;
        }
        _badges[tokenId] = BadgeRecord({
            seasonId: seasonId,
            tierCode: tierCode,
            policyHash: policyHash,
            claimedAt: uint64(block.timestamp),
            revoked: false,
            revokeReasonHash: bytes32(0)
        });

        emit Transfer(address(0), msg.sender, tokenId);
        emit Locked(tokenId);
        emit SeasonBadgeClaimed(tokenId, seasonId, tierCode, policyHash, msg.sender);
    }

    /**
     * @notice 분쟁·어뷰징 확인 시 관리자 멀티시그(REVOKER_ROLE) 전용 회수.
     * @dev 회수 후에도 소유/토큰 기록은 유지되며 revoked=true로 마킹되어 재클레임이 영구 차단된다.
     */
    function revoke(uint256 tokenId, bytes32 reasonHash) external onlyRole(REVOKER_ROLE) {
        if (_owners[tokenId] == address(0)) {
            revert TokenDoesNotExist(tokenId);
        }
        if (_badges[tokenId].revoked) {
            revert TokenRevoked(tokenId);
        }
        if (reasonHash == bytes32(0)) {
            revert InvalidReasonHash();
        }

        _badges[tokenId].revoked = true;
        _badges[tokenId].revokeReasonHash = reasonHash;

        emit SeasonBadgeRevoked(tokenId, reasonHash, msg.sender);
    }

    function isRevoked(uint256 tokenId) external view returns (bool) {
        return _badges[tokenId].revoked;
    }

    function badgeOf(uint256 tokenId)
        external
        view
        returns (
            uint16 seasonId,
            uint8 tierCode,
            bytes32 policyHash,
            uint64 claimedAt,
            bool revoked,
            bytes32 revokeReasonHash
        )
    {
        if (_owners[tokenId] == address(0)) {
            revert TokenDoesNotExist(tokenId);
        }
        BadgeRecord memory rec = _badges[tokenId];
        return (
            rec.seasonId,
            rec.tierCode,
            rec.policyHash,
            rec.claimedAt,
            rec.revoked,
            rec.revokeReasonHash
        );
    }

    /**
     * @notice PII 0 JSON 메타데이터 원문 (tierCode, seasonId, policyHash, revoked만 포함).
     */
    function tokenMetadataJson(uint256 tokenId) public view returns (string memory) {
        if (_owners[tokenId] == address(0)) {
            revert TokenDoesNotExist(tokenId);
        }
        BadgeRecord memory rec = _badges[tokenId];
        return string(
            abi.encodePacked(
                '{"seasonId":',
                _uintToString(rec.seasonId),
                ',"tierCode":',
                _uintToString(rec.tierCode),
                ',"policyHash":"',
                _bytes32ToHex(rec.policyHash),
                '","revoked":',
                rec.revoked ? "true" : "false",
                "}"
            )
        );
    }

    /**
     * @notice ERC-721Metadata tokenURI — 오프라인 자급 Base64 Data URI (PII 0).
     */
    function tokenURI(uint256 tokenId) external view returns (string memory) {
        string memory json = tokenMetadataJson(tokenId);
        return string(abi.encodePacked("data:application/json;base64,", _base64Encode(bytes(json))));
    }

    // -------------------------------------------------------------------------
    // Internal Pure Formatting Helpers (No External Dependencies)
    // -------------------------------------------------------------------------

    function _uintToString(uint256 value) internal pure returns (string memory) {
        if (value == 0) {
            return "0";
        }
        uint256 temp = value;
        uint256 digits;
        while (temp != 0) {
            digits++;
            temp /= 10;
        }
        bytes memory buffer = new bytes(digits);
        while (value != 0) {
            digits -= 1;
            buffer[digits] = bytes1(uint8(48 + uint256(value % 10)));
            value /= 10;
        }
        return string(buffer);
    }

    function _bytes32ToHex(bytes32 value) internal pure returns (string memory) {
        bytes memory buffer = new bytes(66);
        buffer[0] = "0";
        buffer[1] = "x";
        for (uint256 i = 0; i < 32; ) {
            uint8 b = uint8(value[i]);
            buffer[2 + i * 2] = HEX_DIGITS[b >> 4];
            buffer[3 + i * 2] = HEX_DIGITS[b & 0x0f];
            unchecked {
                ++i;
            }
        }
        return string(buffer);
    }

    function _base64Encode(bytes memory data) internal pure returns (string memory) {
        uint256 len = data.length;
        if (len == 0) return "";

        uint256 encodedLen = 4 * ((len + 2) / 3);
        bytes memory result = new bytes(encodedLen);
        bytes memory table = BASE64_TABLE;

        uint256 i;
        uint256 j;
        while (i < len) {
            uint256 a = uint8(data[i]);
            uint256 b = (i + 1 < len) ? uint8(data[i + 1]) : 0;
            uint256 c = (i + 2 < len) ? uint8(data[i + 2]) : 0;
            uint256 triple = (a << 16) | (b << 8) | c;

            result[j] = table[(triple >> 18) & 0x3F];
            result[j + 1] = table[(triple >> 12) & 0x3F];
            result[j + 2] = (i + 1 < len) ? table[(triple >> 6) & 0x3F] : bytes1("=");
            result[j + 3] = (i + 2 < len) ? table[triple & 0x3F] : bytes1("=");

            unchecked {
                i += 3;
                j += 4;
            }
        }
        return string(result);
    }
}
