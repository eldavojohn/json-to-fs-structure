import { spawnSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Readable } from "stream";
import { readStream, runCli } from "../cli";

const createBufferStream = () => {
  let content = "";
  return {
    stream: {
      write(chunk: string | Uint8Array): boolean {
        content +=
          typeof chunk === "string" ? chunk : Buffer.from(chunk).toString();
        return true;
      },
    },
    get output(): string {
      return content;
    },
  };
};

describe("CLI (runCli)", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "json-to-fs-cli-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("should print help text and exit 0 with --help", async () => {
    const out = createBufferStream();
    const err = createBufferStream();
    const code = await runCli(["--help"], {
      stdout: out.stream,
      stderr: err.stream,
    });
    expect(code).toBe(0);
    expect(out.output).toContain("Usage: json-to-fs-structure");
    expect(err.output).toBe("");
  });

  it("should print package version and exit 0 with --version", async () => {
    const out = createBufferStream();
    const err = createBufferStream();
    const code = await runCli(["--version"], {
      stdout: out.stream,
      stderr: err.stream,
    });
    expect(code).toBe(0);
    expect(out.output.trim()).toMatch(/^\d+\.\d+\.\d+/);
    expect(err.output).toBe("");
  });

  it("should create directories from a JSON file with options", async () => {
    const inputFile = path.join(tmpDir, "schema.json");
    const outDir = path.join(tmpDir, "output");
    fs.writeFileSync(
      inputFile,
      JSON.stringify({
        "my app": {
          src: { ignored: {}, stop: { skipped: {} } },
        },
      }),
    );

    const out = createBufferStream();
    const err = createBufferStream();
    const code = await runCli(
      [
        inputFile,
        "--out",
        outDir,
        "--space-replace",
        "-",
        "--ignore",
        "ignored",
        "--stop-word",
        "stop",
      ],
      { stdout: out.stream, stderr: err.stream },
    );

    expect(code).toBe(0);
    expect(err.output).toBe("");
    expect(fs.statSync(path.join(outDir, "my-app", "src")).isDirectory()).toBe(
      true,
    );
    expect(fs.existsSync(path.join(outDir, "my-app", "src", "ignored"))).toBe(
      false,
    );
    expect(fs.existsSync(path.join(outDir, "my-app", "src", "stop"))).toBe(
      false,
    );
  });

  it("should read JSON from stdin when input is '-'", async () => {
    const outDir = path.join(tmpDir, "stdin-out");
    const out = createBufferStream();
    const err = createBufferStream();
    const code = await runCli(["-", "-o", outDir], {
      stdout: out.stream,
      stderr: err.stream,
      readStdin: async () => JSON.stringify({ fromStdin: { nested: {} } }),
    });

    expect(code).toBe(0);
    expect(err.output).toBe("");
    expect(
      fs.statSync(path.join(outDir, "fromStdin", "nested")).isDirectory(),
    ).toBe(true);
  });

  it("should print planned paths and not write to disk with --dry-run", async () => {
    const inputFile = path.join(tmpDir, "dry.json");
    const outDir = path.join(tmpDir, "dry-out");
    fs.writeFileSync(inputFile, JSON.stringify({ alpha: { beta: {} } }));

    const out = createBufferStream();
    const err = createBufferStream();
    const code = await runCli([inputFile, "--out", outDir, "--dry-run"], {
      stdout: out.stream,
      stderr: err.stream,
    });

    expect(code).toBe(0);
    expect(err.output).toBe("");
    expect(out.output.trim().split("\n")).toEqual([
      `${outDir}${path.sep}alpha`,
      `${outDir}${path.sep}alpha${path.sep}beta`,
    ]);
    expect(fs.existsSync(outDir)).toBe(false);
  });

  it("should exit 1 on missing file argument", async () => {
    const out = createBufferStream();
    const err = createBufferStream();
    const code = await runCli([], { stdout: out.stream, stderr: err.stream });
    expect(code).toBe(1);
    expect(err.output).toContain("missing required <json-file> argument");
  });

  it("should exit 1 on unknown CLI flag", async () => {
    const out = createBufferStream();
    const err = createBufferStream();
    const code = await runCli(["--not-a-real-flag"], {
      stdout: out.stream,
      stderr: err.stream,
    });
    expect(code).toBe(1);
    expect(err.output).toContain("Error:");
  });

  it("should exit 1 on invalid JSON or unsafe keys", async () => {
    const badJsonFile = path.join(tmpDir, "bad.json");
    fs.writeFileSync(badJsonFile, "{ not valid json");

    const err1 = createBufferStream();
    const code1 = await runCli([badJsonFile, "-o", tmpDir], {
      stdout: createBufferStream().stream,
      stderr: err1.stream,
    });
    expect(code1).toBe(1);
    expect(err1.output).toContain("Error:");

    const unsafeFile = path.join(tmpDir, "unsafe.json");
    fs.writeFileSync(unsafeFile, JSON.stringify({ "../escape": {} }));

    const err2 = createBufferStream();
    const code2 = await runCli([unsafeFile, "-o", tmpDir], {
      stdout: createBufferStream().stream,
      stderr: err2.stream,
    });
    expect(code2).toBe(1);
    expect(err2.output).toContain("Invalid directory name");
  });

  it("should enforce --max-depth and reject invalid values", async () => {
    const inputFile = path.join(tmpDir, "deep.json");
    fs.writeFileSync(inputFile, JSON.stringify({ a: { b: { c: {} } } }));

    const err1 = createBufferStream();
    const code1 = await runCli(
      [inputFile, "--out", tmpDir, "--dry-run", "--max-depth", "2"],
      { stdout: createBufferStream().stream, stderr: err1.stream },
    );
    expect(code1).toBe(1);
    expect(err1.output).toContain("Maximum depth of 2 exceeded");

    const err2 = createBufferStream();
    const code2 = await runCli(
      [inputFile, "--out", tmpDir, "--dry-run", "--max-depth", "notanumber"],
      { stdout: createBufferStream().stream, stderr: err2.stream },
    );
    expect(code2).toBe(1);
    expect(err2.output).toContain("maxDepth must be a non-negative integer");
  });

  it("should read UTF-8 chunks via readStream", async () => {
    const data = await readStream(
      Readable.from([Buffer.from('{"a":'), " {}}"]),
    );
    expect(data).toBe('{"a": {}}');
  });

  it("should run end-to-end as a Node subprocess reading piped stdin", () => {
    const outDir = path.join(tmpDir, "spawn-out");
    const cliScript = path.resolve(__dirname, "../cli.js");
    const result = spawnSync(
      process.execPath,
      [cliScript, "-", "--out", outDir],
      {
        input: JSON.stringify({ piped: { dir: {} } }),
        encoding: "utf8",
      },
    );

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(fs.statSync(path.join(outDir, "piped", "dir")).isDirectory()).toBe(
      true,
    );
  });
});
