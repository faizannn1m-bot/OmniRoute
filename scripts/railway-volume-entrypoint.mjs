import { spawn } from "node:child_process";
import {
  chownSync,
  lstatSync,
  readdirSync,
} from "node:fs";
import { join } from "node:path";

const dataDir = process.env.DATA_DIR || "/app/data";
const appUid = 1000;
const appGid = 1000;

const [command, ...args] = process.argv.slice(2);

if (!command) {
  console.error(
    "No application command was supplied to the Railway volume entrypoint."
  );
  process.exit(1);
}

function repairOwnership(path) {
  const stat = lstatSync(path);

  // Never follow symbolic links.
  if (stat.isSymbolicLink()) {
    return;
  }

  chownSync(path, appUid, appGid);

  if (stat.isDirectory()) {
    for (const name of readdirSync(path)) {
      repairOwnership(join(path, name));
    }
  }
}

try {
  repairOwnership(dataDir);
  console.log(
    `Successfully repaired ownership of ${dataDir} to ${appUid}:${appGid}`
  );
} catch (error) {
  console.error(
    `Unable to repair ownership of ${dataDir}:`,
    error
  );
  process.exit(1);
}

const child = spawn(command, args, {
  env: process.env,
  stdio: "inherit",
  uid: appUid,
  gid: appGid,
});

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    if (!child.killed) {
      child.kill(signal);
    }
  });
}

child.on("error", (error) => {
  console.error("Application startup failed:", error);
  process.exitCode = 1;
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exitCode = code ?? 1;
  }
});
