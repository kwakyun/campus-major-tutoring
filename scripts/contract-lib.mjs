// 명세(openapi.yaml)와 구현(NestJS 컨트롤러)에서 operation 목록을 읽는 공용 함수.
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const METHODS = ["get", "post", "put", "patch", "delete"];

export function loadSpec() {
  return parse(readFileSync(path.join(root, "packages/contracts/openapi.yaml"), "utf8"));
}

/** 명세 operation 목록. planned=true면 아직 구현되지 않은 operation. */
export function specOperations(spec = loadSpec()) {
  const ops = [];
  for (const [p, item] of Object.entries(spec.paths)) {
    for (const m of METHODS) {
      if (item[m]) ops.push({ method: m.toUpperCase(), path: p, planned: item[m]["x-status"] === "planned", op: item[m] });
    }
  }
  return ops;
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** 컨트롤러 데코레이터에서 구현 operation을 읽는다. 로컬 전용 테스트 경로(/internal/test)는 계약 대상이 아니다. */
export function implementedOperations() {
  const ops = [];
  const files = walk(path.join(root, "apps/api/src/modules")).filter((f) => f.endsWith(".controller.ts"));
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    const controllers = [...src.matchAll(/@Controller\((?:"([^"]*)")?\)([\s\S]*?)(?=@Controller\(|$)/g)];
    for (const [, base = "", body] of controllers) {
      for (const [, method, sub = ""] of body.matchAll(/@(Get|Post|Put|Patch|Delete)\((?:"([^"]*)")?\)/g)) {
        const p = "/" + [base, sub].filter(Boolean).join("/");
        const normalized = p.replace(/:(\w+)/g, "{$1}");
        if (normalized.startsWith("/internal/test")) continue;
        ops.push({ method: method.toUpperCase(), path: normalized, file: path.relative(root, file) });
      }
    }
  }
  return ops;
}

/** 경로 변수 이름 차이는 무시하고 비교한다. */
export const keyOf = (o) => `${o.method} ${o.path.replace(/\{[^}]+\}/g, "{}")}`;
