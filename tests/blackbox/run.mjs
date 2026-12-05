// 블랙박스 테스트 실행기: 환경 프로필마다 API 서버를 직접 띄우고 해당 테스트 파일을 실행한다.
// 사용법: pnpm run test:blackbox  (apps/api를 먼저 빌드한다)
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const serverEntry = path.join(root, "apps/api/dist_app/main.js");

const profiles = [
  {
    name: "local",
    env: { APP_ENV: "local", PAYMENT_MODE: "fake" },
    files: ["imp00.bb.mjs", "imp01.bb.mjs", "imp02.bb.mjs", "imp03.bb.mjs", "imp04.bb.mjs", "imp05.bb.mjs", "imp06.bb.mjs", "imp07.bb.mjs"],
  },
  { name: "staging", env: { APP_ENV: "staging", PAYMENT_MODE: "fake" }, files: ["profile-staging.bb.mjs"] },
  { name: "payment-test", env: { APP_ENV: "local", PAYMENT_MODE: "test" }, files: ["profile-payment-test.bb.mjs"] },
];

const only = process.argv[2];
let failed = false;
let port = 4100;

for (const profile of profiles) {
  if (only && only !== profile.name) continue;
  port += 1;
  const url = `http://localhost:${port}`;
  const server = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, ...profile.env, PORT: String(port) },
    stdio: ["ignore", "ignore", "inherit"],
  });
  let up = false;
  for (let i = 0; i < 50 && !up; i += 1) {
    await sleep(200);
    up = await fetch(`${url}/health`).then((r) => r.ok).catch(() => false);
  }
  if (!up) {
    console.error(`[blackbox] ${profile.name}: 서버가 뜨지 않았습니다.`);
    server.kill();
    process.exit(1);
  }
  console.log(`\n[blackbox] profile=${profile.name} (${url})`);
  const code = await new Promise((resolve) => {
    const t = spawn(process.execPath, ["--test", "--test-concurrency=1", ...profile.files.map((f) => path.join(here, f))], {
      env: { ...process.env, API_URL: url },
      stdio: "inherit",
    });
    t.on("exit", resolve);
  });
  server.kill();
  if (code !== 0) failed = true;
}

process.exit(failed ? 1 : 0);
