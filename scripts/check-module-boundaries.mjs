#!/usr/bin/env node
/**
 * CI Gate 7 — 모듈 경계 정적 검사 (B1~B6, docs/architecture/module-boundaries.md).
 * 위반이 1건이라도 있으면 파일·규칙·라인을 출력하고 종료 코드 1을 반환한다.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiSrcDir = path.join(root, "apps/api/src");
const apiModulesDir = path.join(root, "apps/api/src/modules");
const apiCommonPortsDir = path.join(root, "apps/api/src/common/ports");
const apiCommonStorageDir = path.join(root, "apps/api/src/common/storage");
const apiCommonPolicyDir = path.join(root, "apps/api/src/common/policy");
const apiCommonContactFilterDir = path.join(root, "apps/api/src/common/contact-filter");
const apiPostgresDir = path.join(root, "apps/api/src/common/persistence/postgres");
const webAppDir = path.join(root, "apps/web/src/app");

const B1_AUTH_ALLOWLIST = new Set([
  "auth/session.guard",
  "auth/session-user",
  "auth/current-user.decorator",
  "auth/roles.guard",
  "auth/operator-permission.guard",
]);

const B5_NETWORK_PACKAGES = new Set(["axios", "http", "https", "node:http", "node:https"]);

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function relFromRoot(absPath) {
  return toPosix(path.relative(root, absPath));
}

function walkTs(dir) {
  if (!existsSync(dir)) return [];
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkTs(full));
    } else if (full.endsWith(".ts") || full.endsWith(".tsx")) {
      results.push(full);
    }
  }
  return results;
}

function isTestFile(absPath) {
  const norm = toPosix(absPath);
  return (
    norm.endsWith(".spec.ts") ||
    norm.endsWith(".e2e-spec.ts") ||
    norm.endsWith(".test.ts") ||
    norm.endsWith(".spec.tsx") ||
    norm.endsWith(".test.tsx")
  );
}

/**
 * 주석(//, /* *\/)을 줄바꿈을 유지한 공백으로 치환해 오탐을 방지한다.
 * 문자열 리터럴 내부의 `//`나 `/*`는 보존한다.
 */
function stripCommentsPreserveLines(src) {
  let out = "";
  let i = 0;
  const len = src.length;
  let state = "code"; // code | single | double | template | lineComment | blockComment

  while (i < len) {
    const ch = src[i];
    const next = i + 1 < len ? src[i + 1] : "";

    if (state === "code") {
      if (ch === "/" && next === "/") {
        state = "lineComment";
        out += "  ";
        i += 2;
        continue;
      }
      if (ch === "/" && next === "*") {
        state = "blockComment";
        out += "  ";
        i += 2;
        continue;
      }
      if (ch === "'") state = "single";
      else if (ch === '"') state = "double";
      else if (ch === "`") state = "template";
      out += ch;
      i += 1;
    } else if (state === "single" || state === "double" || state === "template") {
      out += ch;
      if (ch === "\\" && i + 1 < len) {
        out += next;
        i += 2;
        continue;
      }
      if (
        (state === "single" && ch === "'") ||
        (state === "double" && ch === '"') ||
        (state === "template" && ch === "`")
      ) {
        state = "code";
      }
      i += 1;
    } else if (state === "lineComment") {
      if (ch === "\n") {
        state = "code";
        out += "\n";
      } else {
        out += " ";
      }
      i += 1;
    } else if (state === "blockComment") {
      if (ch === "*" && next === "/") {
        state = "code";
        out += "  ";
        i += 2;
      } else {
        out += ch === "\n" ? "\n" : " ";
        i += 1;
      }
    }
  }
  return out;
}

function lineNumberAt(src, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (src[i] === "\n") line += 1;
  }
  return line;
}

/**
 * 주석이 제거된 소스에서 import / export-from / require 구문을 추출한다.
 * @returns {Array<{ specifier: string, isTypeOnly: boolean, line: number }>}
 */
function extractImports(cleanSrc) {
  const found = [];

  // 1) import [type] ... from "..." / export [type] ... from "..."
  const fromRe = /\b(import|export)\s+(type\s+)?(?:[\s\S]*?)\bfrom\s*["']([^"']+)["']/g;
  let m;
  while ((m = fromRe.exec(cleanSrc)) !== null) {
    found.push({
      specifier: m[3],
      isTypeOnly: Boolean(m[2]),
      line: lineNumberAt(cleanSrc, m.index),
    });
  }

  // 2) side-effect import "..."
  const sideEffectRe = /^\s*import\s+["']([^"']+)["']/gm;
  while ((m = sideEffectRe.exec(cleanSrc)) !== null) {
    found.push({
      specifier: m[1],
      isTypeOnly: false,
      line: lineNumberAt(cleanSrc, m.index),
    });
  }

  // 3) require("...")
  const requireRe = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;
  while ((m = requireRe.exec(cleanSrc)) !== null) {
    found.push({
      specifier: m[1],
      isTypeOnly: false,
      line: lineNumberAt(cleanSrc, m.index),
    });
  }

  return found;
}

function resolveRelativeTs(fromFile, specifier) {
  if (!specifier.startsWith(".")) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ];
  for (const c of candidates) {
    if (existsSync(c) && statSync(c).isFile()) {
      return c;
    }
  }
  return base;
}

function isInsideDir(targetPath, parentDir) {
  const rel = path.relative(parentDir, targetPath);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function stripTsExtension(p) {
  return p.replace(/\.(tsx|ts)$/, "");
}

function isAllowedCrossModuleTarget(importerAbs, targetRelNoExt) {
  if (B1_AUTH_ALLOWLIST.has(targetRelNoExt)) return true;

  const base = path.posix.basename(targetRelNoExt);
  if (
    base.endsWith(".service") ||
    base.endsWith(".port") ||
    base.endsWith(".types") ||
    base.endsWith(".policy")
  ) {
    return true;
  }

  if (base.endsWith(".module")) {
    return importerAbs.endsWith(".module.ts");
  }

  return false;
}

function isB5AllowedPath(absPath) {
  const rel = toPosix(path.relative(apiModulesDir, absPath));
  return (
    /^ai-studio\/(?:.*\/)?providers\//.test(rel) ||
    /^badge-ledger\/(?:.*\/)?anchor\//.test(rel) ||
    /^safety\/(?:.*\/)?anchor\//.test(rel)
  );
}

function runChecks() {
  const violations = [];
  const apiFiles = walkTs(apiSrcDir);
  const webFiles = walkTs(webAppDir);
  const scannedFiles = new Set();

  // 런타임 import 그래프 (B6용 — apps/api/src/modules/** 비테스트 파일)
  const moduleGraph = new Map();

  for (const file of apiFiles) {
    scannedFiles.add(file);
    const raw = readFileSync(file, "utf8");
    const clean = stripCommentsPreserveLines(raw);
    const imports = extractImports(clean);
    const isTest = isTestFile(file);
    const inModules = isInsideDir(file, apiModulesDir);
    const inCommonPorts = isInsideDir(file, apiCommonPortsDir);
    const inCommonStorage = isInsideDir(file, apiCommonStorageDir);
    const inCommonPolicyOrFilter =
      isInsideDir(file, apiCommonPolicyDir) || isInsideDir(file, apiCommonContactFilterDir);
    const isPortFile = inCommonPorts || file.endsWith(".port.ts");
    const inPostgres = isInsideDir(file, apiPostgresDir);

    if (inModules && !isTest) {
      moduleGraph.set(file, []);
    }

    for (const imp of imports) {
      const { specifier, isTypeOnly, line } = imp;
      const resolved = resolveRelativeTs(file, specifier);

      // B3: pg 패키지 격리
      if (!isTest && (specifier === "pg" || specifier.startsWith("pg/"))) {
        if (!inPostgres) {
          violations.push({
            rule: "B3",
            file: relFromRoot(file),
            line,
            message: `'pg' 패키지 import는 common/persistence/postgres/**에서만 허용됩니다 (found: "${specifier}")`,
          });
        }
      }

      // B8: @aws-sdk/* 패키지 격리 (common/storage/** 전용)
      if (!isTest && specifier.startsWith("@aws-sdk/")) {
        if (!inCommonStorage) {
          violations.push({
            rule: "B8",
            file: relFromRoot(file),
            line,
            message: `'@aws-sdk/*' import는 common/storage/**에서만 허용됩니다 (found: "${specifier}")`,
          });
        }
      }

      // B9: common/policy/** 및 common/contact-filter/** 순수성 (modules/** 런타임 import 및 pg 금지)
      if (!isTest && inCommonPolicyOrFilter && resolved && isInsideDir(resolved, apiModulesDir) && !isTypeOnly) {
        violations.push({
          rule: "B9",
          file: relFromRoot(file),
          line,
          message: `common/policy/** 및 common/contact-filter/**는 modules/** 런타임 import를 금지합니다 (found: "${specifier}")`,
        });
      }

      // B2: 포트 순수성
      if (isPortFile) {
        if (specifier === "@nestjs" || specifier.startsWith("@nestjs/")) {
          violations.push({
            rule: "B2",
            file: relFromRoot(file),
            line,
            message: `포트 파일은 '@nestjs/*'를 import할 수 없습니다 (found: "${specifier}")`,
          });
        }
        if (specifier === "pg" || specifier.startsWith("pg/")) {
          violations.push({
            rule: "B2",
            file: relFromRoot(file),
            line,
            message: `포트 파일은 'pg'를 import할 수 없습니다 (found: "${specifier}")`,
          });
        }
        if (resolved && isInsideDir(resolved, apiModulesDir) && !isTypeOnly) {
          const targetRelNoExt = stripTsExtension(toPosix(path.relative(apiModulesDir, resolved)));
          const targetBase = path.posix.basename(targetRelNoExt);
          if (inCommonPorts) {
            violations.push({
              rule: "B2",
              file: relFromRoot(file),
              line,
              message: `common/ports/**는 modules/** 값 import를 금지합니다 (import type만 허용, found: "${specifier}")`,
            });
          } else {
            // 도메인 *.port.ts: 순수 타입 파일(*.types, session-user) 외 값 import 금지
            const isPureTypeTarget =
              targetBase.endsWith(".types") || targetRelNoExt === "auth/session-user";
            if (!isPureTypeTarget) {
              violations.push({
                rule: "B2",
                file: relFromRoot(file),
                line,
                message: `포트 파일은 어댑터·서비스·컨트롤러·저장소 구현을 값 import할 수 없습니다 (found: "${specifier}")`,
              });
            }
          }
        }
      }

      // B1: 교차 모듈 import 제한
      if (inModules && !isTest && resolved && isInsideDir(resolved, apiModulesDir)) {
        const sourceMod = toPosix(path.relative(apiModulesDir, file)).split("/")[0];
        const targetRelNoExt = stripTsExtension(toPosix(path.relative(apiModulesDir, resolved)));
        const targetMod = targetRelNoExt.split("/")[0];

        if (
          (sourceMod === "classroom" && targetMod === "safety") ||
          (sourceMod === "safety" && targetMod === "classroom")
        ) {
          violations.push({
            rule: "B1",
            file: relFromRoot(file),
            line,
            message: `modules/classroom/** ↔ modules/safety/** 간 상호 import 금지 (HTTP 계약 또는 common/ports/**만 사용, found: "${specifier}")`,
          });
        } else if (targetMod !== sourceMod && !isAllowedCrossModuleTarget(file, targetRelNoExt)) {
          violations.push({
            rule: "B1",
            file: relFromRoot(file),
            line,
            message: `교차 모듈 import 금지: ${sourceMod} -> ${targetRelNoExt} (허용: *.service, *.port, *.types, *.policy, *.module[모듈 파일 한정], auth 가드)`,
          });
        }

        // B6 그래프 간선 추가 (런타임 import만 — import type 제외)
        if (!isTypeOnly && existsSync(resolved) && statSync(resolved).isFile() && !isTestFile(resolved)) {
          moduleGraph.get(file).push(resolved);
        }
      }

      // B5: 외부 네트워크 패키지 import 격리
      if (inModules && !isTest && !isB5AllowedPath(file) && B5_NETWORK_PACKAGES.has(specifier)) {
        violations.push({
          rule: "B5",
          file: relFromRoot(file),
          line,
          message: `외부 네트워크 패키지 import 금지 ("${specifier}"). 예외: ai-studio/**/providers/**, badge-ledger/**/anchor/**, safety/**/anchor/**`,
        });
      }
    }

    // B5: fetch() 직접 호출 검사
    if (inModules && !isTest && !isB5AllowedPath(file)) {
      const fetchRe = /(?:(?<![.\w$])fetch|\bglobalThis\.fetch)\s*\(/g;
      let m;
      while ((m = fetchRe.exec(clean)) !== null) {
        violations.push({
          rule: "B5",
          file: relFromRoot(file),
          line: lineNumberAt(clean, m.index),
          message:
            "외부 네트워크 fetch() 호출 금지. 예외: ai-studio/**/providers/**, badge-ledger/**/anchor/**, safety/**/anchor/**",
        });
      }
    }
  }

  // B4: 웹 계층 격리 (apps/web/src/app/<segment>/** -> 다른 <other-segment>/**)
  for (const file of webFiles) {
    scannedFiles.add(file);
    if (isTestFile(file)) continue;
    const raw = readFileSync(file, "utf8");
    const clean = stripCommentsPreserveLines(raw);
    const imports = extractImports(clean);
    const relWeb = toPosix(path.relative(webAppDir, file));
    const sourceParts = relWeb.split("/");
    const sourceSeg = sourceParts.length > 1 ? sourceParts[0] : null;

    for (const imp of imports) {
      const { specifier, line } = imp;
      if (!specifier.startsWith(".")) continue;
      const resolved = resolveRelativeTs(file, specifier);
      if (!resolved || !isInsideDir(resolved, webAppDir)) continue;

      const targetRel = toPosix(path.relative(webAppDir, resolved));
      const targetParts = targetRel.split("/");
      const targetSeg = targetParts.length > 1 ? targetParts[0] : null;

      if (sourceSeg && targetSeg && sourceSeg !== targetSeg) {
        violations.push({
          rule: "B4",
          file: relFromRoot(file),
          line,
          message: `웹 라우트 세그먼트 간 상대경로 import 금지: app/${sourceSeg} -> app/${targetSeg} (공용은 components/** 또는 lib/** 사용)`,
        });
      }
    }
  }

  // B6: 순환 import DFS 검사 (apps/api/src/modules/**)
  const visitState = new Map(); // 0/undefined=unvisited, 1=visiting, 2=visited
  const reportedCycleKeys = new Set();

  function dfs(node, stack) {
    visitState.set(node, 1);
    stack.push(node);

    for (const next of moduleGraph.get(node) ?? []) {
      const st = visitState.get(next);
      if (st === 1) {
        const idx = stack.indexOf(next);
        const cycleNodes = stack.slice(idx).concat(next).map((p) => relFromRoot(p));
        const canonical = [...new Set(cycleNodes)].sort().join("|");
        if (!reportedCycleKeys.has(canonical)) {
          reportedCycleKeys.add(canonical);
          violations.push({
            rule: "B6",
            file: relFromRoot(node),
            line: 1,
            message: `순환 import 감지: ${cycleNodes.join(" -> ")}`,
          });
        }
      } else if (!st && moduleGraph.has(next)) {
        dfs(next, stack);
      }
    }

    stack.pop();
    visitState.set(node, 2);
  }

  for (const node of moduleGraph.keys()) {
    if (!visitState.get(node)) {
      dfs(node, []);
    }
  }

  return {
    scannedCount: scannedFiles.size,
    violations,
  };
}

const result = runChecks();

if (result.violations.length > 0) {
  console.error(
    `[check:boundaries] 검사 파일 ${result.scannedCount}개, 위반 ${result.violations.length}건`,
  );
  for (const v of result.violations) {
    console.error(`  [${v.rule}] ${v.file}:${v.line} — ${v.message}`);
  }
  process.exit(1);
}

console.log(`[check:boundaries] 검사 파일 ${result.scannedCount}개, 위반 0건 — 통과`);
process.exit(0);
