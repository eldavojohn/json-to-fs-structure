# json-to-fs-structure

Zero-dependency TypeScript library and CLI for turning JSON objects into directory structures on disk.

- Supports **ESM** (`import`) and **CommonJS** (`require`) with bundled TypeScript definitions
- Uses non-blocking `fs/promises` I/O and supports `async` callbacks and procedures
- Protects against path traversal (`..`, `/`, `\`, null bytes) when building paths from JSON keys
- Includes a zero-dependency CLI (`npx json-to-fs-structure`) and `dryRun` mode

## Installation

```bash
npm install json-to-fs-structure
# or
yarn add json-to-fs-structure
```

Requires Node.js `>= 18.0.0`.

## Usage

### ESM / TypeScript

```ts
import { jsonToFsStructure } from "json-to-fs-structure";

await jsonToFsStructure({
  filePath: "./output",
  jsonObject: {
    testArrayField5: [
      { somedir: {} },
      { anotherdir: {} },
      {
        andanotherdir: {
          interiorone: {
            interiortwo: {
              interiorthree: [{ interiorfour: {} }, { interiorfive: {} }],
            },
          },
        },
      },
    ],
  },
});
```

### CommonJS (with Express)

```js
const express = require("express");
const { jsonToFsStructure } = require("json-to-fs-structure");
const app = express();

app.get("/", async (req, res, next) => {
  try {
    await jsonToFsStructure({
      filePath: ".",
      jsonObject: {
        testArrayField5: [
          { somedir: {} },
          { anotherdir: {} },
          {
            andanotherdir: {
              interiorone: {
                interiortwo: {
                  interiorthree: [{ interiorfour: {} }, { interiorfive: {} }],
                },
              },
            },
          },
        ],
      },
    });
    res.send("Hello world!");
  } catch (err) {
    next(err);
  }
});

app.listen(3000);
```

Either example produces a directory tree like this:

![directory example of json to fs](documentation/sample-result.png?raw=true "directory example of json to fs")

## Executing Procedures During Traversal

You can run a synchronous or `async` procedure on leaf directories, non-leaf directories, or every directory using:

- `jsonToFsWithLeafFunction` — runs `leafProcedure` on empty object leaves (`{}`) and matched `stopWord` keys
- `jsonToFsWithNonLeafFunction` — runs `nonLeafProcedure` on non-leaf directories before descending into children
- `jsonToFsWithFunction` — runs `procedure` on every created directory (both non-leaf and leaf)

All procedures have the signature:

```ts
(
  filePath: string,
  accumulator: T,
  value: unknown,
  property: string,
) => T | void | Promise<T | void>;
```

`context` is deep-cloned down each branch (pass-by-value), so mutations or returned values from a parent directory flow only to its descendants and never leak across sibling branches:

```ts
import { jsonToFsWithFunction } from "json-to-fs-structure";

interface BranchContext {
  depth: number;
  trail: string[];
}

const visited: Array<{ path: string; depth: number; trail: string[] }> = [];

await jsonToFsWithFunction<BranchContext>({
  filePath: "./output",
  jsonObject: {
    project: {
      src: { components: {}, utils: {} },
      tests: {},
    },
  },
  context: { depth: 0, trail: [] },
  procedure: (dirPath, acc, _value, property) => {
    const next: BranchContext = {
      depth: acc.depth + 1,
      trail: [...acc.trail, property],
    };
    visited.push({ path: dirPath, ...next });
    return next;
  },
});
```

## Options Reference

| Option         | Type                          | Default | Description                                                                                 |
| -------------- | ----------------------------- | ------- | ------------------------------------------------------------------------------------------- |
| `jsonObject`   | `unknown`                     | —       | JSON-like object or array whose keys define the directory structure.                        |
| `filePath`     | `string`                      | `"."`   | Base target directory (created automatically if it does not exist).                         |
| `callback`     | `() => void \| Promise<void>` | —       | Optional callback invoked after traversal finishes.                                         |
| `stopWord`     | `string \| string[]`          | —       | Key name(s) at which traversal stops descending (still triggers `leafProcedure` if set).    |
| `ignoredWords` | `string[]`                    | `[]`    | Key names to skip completely (no directory created and no procedure called).                |
| `spaceReplace` | `string`                      | —       | Replacement string for spaces in generated directory names (e.g., `"-"` or `"_"`).          |
| `dryRun`       | `boolean`                     | `false` | Validates all directory names and runs procedures without creating any directories on disk. |
| `maxDepth`     | `number`                      | —       | Optional maximum allowed directory nesting depth (non-negative integer).                    |
| `context`      | `T`                           | `{}`    | Initial per-branch accumulator (only on `jsonToFsWith*Function`).                           |

### Path Safety & Input Validation

Any JSON key (or `spaceReplace` result) that is empty, `.`, `..`, contains `/` or `\`, contains Windows-illegal or control characters (`< > : " | ? *` or `0x00`–`0x1f`), ends with a trailing `.` or space, matches a Windows reserved device name (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`), or resolves outside `filePath` causes the returned `Promise` to reject with an `Error`. Circular references in `jsonObject` and depths exceeding `maxDepth` also reject cleanly.

## CLI

Run directly with `npx` or install globally:

```bash
npx json-to-fs-structure schema.json --out ./output
```

Read JSON from `stdin` using `-`:

```bash
echo '{"src":{"components":{},"utils":{}}}' | npx json-to-fs-structure - --out ./app
```

Preview planned directories without writing to disk:

```bash
npx json-to-fs-structure schema.json --out ./output --dry-run
```

CLI flags:

- `-o, --out <dir>` — Target output directory (default: `.`)
- `-s, --stop-word <word>` — Stop descending at this key (repeatable)
- `-i, --ignore <word>` — Ignore this key completely (repeatable)
- `-r, --space-replace <str>` — Replace spaces in directory names
- `--max-depth <n>` — Maximum allowed directory nesting depth
- `--dry-run` — Validate and print planned paths without writing
- `-v, --version` — Print package version
- `-h, --help` — Show help text

## Development

```bash
yarn install
yarn build         # Build dual CJS + ESM outputs into dist/
yarn test          # Run Jest test suite
yarn test:coverage # Run Jest with coverage thresholds
yarn lint          # Run ESLint
yarn format        # Format with Prettier and ESLint
yarn audit         # Audit dependencies
```
