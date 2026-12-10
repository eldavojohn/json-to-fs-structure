#!/usr/bin/env node
import { existsSync, readFileSync } from "fs";
import { readFile } from "fs/promises";
import { resolve } from "path";
import { parseArgs } from "util";
import { jsonToFsStructure, jsonToFsWithFunction } from "./index";

export interface CliIo {
  stdout?: Pick<NodeJS.WritableStream, "write">;
  stderr?: Pick<NodeJS.WritableStream, "write">;
  readStdin?: () => Promise<string>;
}

const HELP_TEXT = `Usage: json-to-fs-structure <json-file | -> [options]

Creates a directory structure from the keys of a JSON file (or stdin when "-").

Options:
  -o, --out <dir>             Target output directory (default: ".")
  -s, --stop-word <word>      Stop descending at this key (repeatable)
  -i, --ignore <word>         Ignore this key completely (repeatable)
  -r, --space-replace <str>   Replace spaces in directory names with <str>
      --max-depth <n>         Maximum allowed directory nesting depth
      --dry-run               Validate and print planned paths without writing
  -v, --version               Print package version
  -h, --help                  Show this help message
`;

const readPackageVersion = (): string => {
  const candidates = [
    resolve(__dirname, "../../package.json"),
    resolve(__dirname, "../package.json"),
    resolve(__dirname, "package.json"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      const pkg = JSON.parse(readFileSync(candidate, "utf8")) as {
        version?: string;
        name?: string;
      };
      if (pkg.name === "json-to-fs-structure" && pkg.version) {
        return pkg.version;
      }
    }
  }
  return "unknown";
};

export const readStream = async (
  stream: AsyncIterable<Buffer | string>,
): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString("utf8");
};

export async function runCli(
  argv: string[] = process.argv.slice(2),
  io: CliIo = {},
): Promise<number> {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const readStdin = io.readStdin ?? (() => readStream(process.stdin));

  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        out: { type: "string", short: "o", default: "." },
        "stop-word": { type: "string", short: "s", multiple: true },
        ignore: { type: "string", short: "i", multiple: true },
        "space-replace": { type: "string", short: "r" },
        "max-depth": { type: "string" },
        "dry-run": { type: "boolean", default: false },
        version: { type: "boolean", short: "v", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (err) {
    stderr.write(
      `Error: ${err instanceof Error ? err.message : String(err)}\n${HELP_TEXT}`,
    );
    return 1;
  }

  const { values, positionals } = parsed;

  if (values.help) {
    stdout.write(HELP_TEXT);
    return 0;
  }

  if (values.version) {
    stdout.write(`${readPackageVersion()}\n`);
    return 0;
  }

  if (positionals.length === 0) {
    stderr.write(`Error: missing required <json-file> argument.\n${HELP_TEXT}`);
    return 1;
  }

  const inputPath = positionals[0];

  try {
    const raw =
      inputPath === "-" ? await readStdin() : await readFile(inputPath, "utf8");
    const jsonObject: unknown = JSON.parse(raw);

    const stopWord = values["stop-word"];
    const ignoredWords = values.ignore ?? [];
    const spaceReplace = values["space-replace"];
    const filePath = values.out;
    const dryRun = values["dry-run"];
    const maxDepthRaw = values["max-depth"];
    const maxDepth =
      maxDepthRaw !== undefined ? Number(maxDepthRaw) : undefined;

    if (dryRun) {
      await jsonToFsWithFunction({
        jsonObject,
        filePath,
        stopWord,
        ignoredWords,
        spaceReplace,
        maxDepth,
        dryRun: true,
        procedure: (dirPath) => {
          stdout.write(`${dirPath}\n`);
        },
      });
    } else {
      await jsonToFsStructure({
        jsonObject,
        filePath,
        stopWord,
        ignoredWords,
        spaceReplace,
        maxDepth,
      });
    }

    return 0;
  } catch (err) {
    stderr.write(
      `Error: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    return 1;
  }
}

if (require.main === module) {
  runCli().then((code) => {
    process.exitCode = code;
  });
}
