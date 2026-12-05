#!/usr/bin/env node
// openapi.yaml → apps/web/src/lib/generated/api-operations.ts 생성 (명세서 IMP-06-R5).
// 웹 클라이언트는 이 파일의 operation 키로만 API를 호출한다. 명세에서 경로가 바뀌면 웹 타입체크가 실패한다.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { root, specOperations } from "./contract-lib.mjs";

const ops = specOperations().filter((o) => !o.planned);
const lines = ops
  .sort((a, b) => `${a.path} ${a.method}`.localeCompare(`${b.path} ${b.method}`))
  .map((o) => `  "${o.method} ${o.path}": { method: "${o.method}", path: "${o.path}" },`);

const out = `// 자동 생성 파일입니다. 직접 수정하지 말고 \`pnpm run contracts:generate\`를 실행하세요.
// 원본: packages/contracts/openapi.yaml (x-status: planned 제외)

export const API_OPERATIONS = {
${lines.join("\n")}
} as const;

export type ApiOperation = keyof typeof API_OPERATIONS;
export type HttpMethod = (typeof API_OPERATIONS)[ApiOperation]["method"];

export interface ApiEndpoint {
  method: HttpMethod;
  path: string;
}

/** operation 키와 경로 변수로 실제 요청 경로를 만든다. */
export function apiEndpoint(operation: ApiOperation, params: Record<string, string> = {}): ApiEndpoint {
  const { method, path } = API_OPERATIONS[operation];
  const resolved = path.replace(/\\{(\\w+)\\}/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(\`경로 변수 \${name}가 필요합니다: \${operation}\`);
    return encodeURIComponent(value);
  });
  return { method, path: resolved };
}
`;
const target = path.join(root, "apps/web/src/lib/generated/api-operations.ts");
mkdirSync(path.dirname(target), { recursive: true });
writeFileSync(target, out);
console.log(`[contracts:generate] ${ops.length}개 operation → ${path.relative(root, target)}`);
