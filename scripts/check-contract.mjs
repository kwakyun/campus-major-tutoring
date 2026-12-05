#!/usr/bin/env node
// 명세와 구현의 operation 목록·오류 코드를 비교한다 (명세서 IMP-06-R7). 차이가 있으면 종료 코드 1.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { implementedOperations, keyOf, loadSpec, root, specOperations } from "./contract-lib.mjs";

export async function compareContract() {
  const spec = loadSpec();
  const specOps = specOperations(spec);
  const active = new Set(specOps.filter((o) => !o.planned).map(keyOf));
  const implemented = implementedOperations();
  const implKeys = new Set(implemented.map(keyOf));

  const errorsSrc = readFileSync(path.join(root, "apps/api/src/common/errors.ts"), "utf8");
  const block = errorsSrc.match(/HTTP_STATUS_BY_CODE = \{([\s\S]*?)\}/)[1];
  const implCodes = [...block.matchAll(/^\s*([A-Z_]+):/gm)].map((m) => m[1]).sort();
  const specCodes = [...spec.components.schemas.Error.properties.code.enum].sort();
  const pay = specOps.find((o) => o.method === "POST" && o.path === "/bookings/{id}/pay");

  return {
    specOps: specOps.map(keyOf),
    implemented: [...implKeys].sort(),
    missingInSpec: [...implKeys].filter((k) => !active.has(k)).sort(),
    missingInImpl: [...active].filter((k) => !implKeys.has(k)).sort(),
    errorCodesMatch: JSON.stringify(implCodes) === JSON.stringify(specCodes),
    implCodes,
    specCodes,
    payReplacedIn: pay?.op["x-replaced-in"] ?? null,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = await compareContract();
  console.log(`[contracts:check] 구현 ${r.implemented.length}개, 명세 ${r.specOps.length}개(planned 포함)`);
  let ok = true;
  if (r.missingInSpec.length) {
    ok = false;
    console.error("명세에 없는 구현:\n  " + r.missingInSpec.join("\n  "));
  }
  if (r.missingInImpl.length) {
    ok = false;
    console.error("구현되지 않은 명세(x-status: planned 표시 필요):\n  " + r.missingInImpl.join("\n  "));
  }
  if (!r.errorCodesMatch) {
    ok = false;
    console.error(`오류 코드 불일치\n  구현: ${r.implCodes.join(", ")}\n  명세: ${r.specCodes.join(", ")}`);
  }
  console.log(ok ? "[contracts:check] 일치" : "[contracts:check] 불일치");
  process.exit(ok ? 0 : 1);
}
