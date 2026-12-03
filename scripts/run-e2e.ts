import { spawn } from "node:child_process";
import { MongoMemoryReplSet } from "mongodb-memory-server";

function runCommand(
  cmd: string,
  args: string[],
  env: Record<string, string | undefined>
): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: "inherit",
      shell: true,
      env: { ...process.env, ...env },
    });
    child.on("exit", (code) => resolve(code ?? 1));
    child.on("error", reject);
  });
}

async function waitForServer(url: string, timeoutMs = 45000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  console.log("Starting MongoMemoryReplSet for E2E...");
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const mongoUri = replSet.getUri();
  const port = "3100";
  const baseUrl = `http://127.0.0.1:${port}`;

  const serverEnv: Record<string, string> = {
    NODE_ENV: "production",
    MONGODB_URI: mongoUri,
    AUTH_SECRET: "e2e-hesabam-auth-secret-minimum-32-chars!!",
    AUTH_URL: baseUrl,
    CRON_SECRET: "e2e-cron-secret-123456",
  };

  console.log("Starting Next.js production server on port 3100...");
  const server = spawn("npx", ["next", "start", "-p", port, "-H", "127.0.0.1"], {
    stdio: "inherit",
    shell: true,
    env: { ...process.env, ...serverEnv },
  });

  let exitCode = 1;
  try {
    await waitForServer(`${baseUrl}/api/health`);
    console.log("Running Playwright E2E tests...");
    exitCode = await runCommand("npx", ["playwright", "test"], {
      E2E_BASE_URL: baseUrl,
    });
  } finally {
    server.kill("SIGTERM");
    await replSet.stop();
  }

  process.exit(exitCode);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
