import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";

function start(port) {
  const folder = mkdtempSync(join(tmpdir(), "gather-startup-"));
  const child = spawn(process.execPath, ["server/index.js"], {
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_PATH: join(folder, "test.sqlite"),
      JWT_SECRET: "startup-test-secret-not-for-production",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (data) => {
    output += data;
  });
  child.stderr.on("data", (data) => {
    output += data;
  });
  return {
    child,
    output: () => output,
    clean: () => rmSync(folder, { recursive: true, force: true }),
  };
}

test(
  "a busy port reports the real error and exits unsuccessfully",
  { timeout: 10000 },
  async () => {
    const blocker = createServer();
    blocker.listen(0, "127.0.0.1");
    await once(blocker, "listening");
    const run = start(blocker.address().port);
    try {
      const [code] = await once(run.child, "close");
      assert.equal(code, 1);
      assert.match(run.output(), /EADDRINUSE/);
      assert.doesNotMatch(run.output(), /Ticket booking: http/);
    } finally {
      blocker.close();
      run.child.kill();
      run.clean();
    }
  },
);

test(
  "successful startup stays alive and serves HTTP",
  { timeout: 10000 },
  async () => {
    const run = start(0);
    try {
      let output = "";
      for await (const chunk of run.child.stdout) {
        output += chunk;
        const match = output.match(/Ticket booking: http:\/\/localhost:(\d+)/);
        if (match) {
          assert.notEqual(Number(match[1]), 0);
          const response = await fetch(
            `http://127.0.0.1:${match[1]}/api/events`,
          );
          assert.equal(response.status, 401);
          assert.equal(run.child.exitCode, null);
          break;
        }
      }
      assert.match(output, /Ticket booking: http/);
    } finally {
      const closed = once(run.child, "close");
      run.child.kill();
      await closed;
      run.clean();
    }
  },
);
