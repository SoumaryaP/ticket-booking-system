import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app.js";
import { execFileSync } from "node:child_process";
const folder = mkdtempSync(join(tmpdir(), "gather-browser-"));
const databasePath = join(folder, "browser.sqlite");
execFileSync(process.execPath, ["server/seed.js"], {
  env: {
    ...process.env,
    DATABASE_PATH: databasePath,
    ADMIN_EMAIL: "admin@example.com",
    ADMIN_PASSWORD: "browser-admin-password",
  },
});
const { app, db } = createApp({
  databasePath,
  jwtSecret: "browser-test-secret-not-for-production",
});
const server = app.listen(3101, "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () =>
    server.close(() => {
      db.close();
      rmSync(folder, { recursive: true, force: true });
      process.exit();
    }),
  );
