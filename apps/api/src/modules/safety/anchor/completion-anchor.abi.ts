export const COMPLETION_REGISTRY_ABI = [
  {
    type: "function",
    name: "anchor",
    stateMutability: "nonpayable",
    inputs: [{ name: "leafHash", type: "bytes32" }],
    outputs: [],
  },
  {
    type: "function",
    name: "isAnchored",
    stateMutability: "view",
    inputs: [{ name: "leafHash", type: "bytes32" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "anchoredAt",
    stateMutability: "view",
    inputs: [{ name: "leafHash", type: "bytes32" }],
    outputs: [{ name: "", type: "uint64" }],
  },
] as const;
