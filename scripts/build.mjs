import { execFileSync } from "node:child_process";
import { chmodSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const require = createRequire(import.meta.url);
const tsPkgPath = require.resolve("typescript/package.json");
const tsPkg = JSON.parse(readFileSync(tsPkgPath, "utf8"));
const tscBin = resolve(dirname(tsPkgPath), tsPkg.bin.tsc);

const runTsc = (tsconfig) => {
  execFileSync(process.execPath, [tscBin, "-p", resolve(rootDir, tsconfig)], {
    cwd: rootDir,
    stdio: "inherit",
  });
};

const isTestBuild = process.argv.includes("--test");

if (isTestBuild) {
  rmSync(resolve(rootDir, "dist-test"), { recursive: true, force: true });
  runTsc("tsconfig.test.json");
} else {
  rmSync(resolve(rootDir, "dist"), { recursive: true, force: true });
  runTsc("tsconfig.build.cjs.json");
  runTsc("tsconfig.build.esm.json");

  writeFileSync(
    resolve(rootDir, "dist/cjs/package.json"),
    `${JSON.stringify({ type: "commonjs" }, null, 2)}\n`,
  );
  writeFileSync(
    resolve(rootDir, "dist/esm/package.json"),
    `${JSON.stringify({ type: "module" }, null, 2)}\n`,
  );

  if (process.platform !== "win32") {
    chmodSync(resolve(rootDir, "dist/cjs/cli.js"), 0o755);
  }
}
