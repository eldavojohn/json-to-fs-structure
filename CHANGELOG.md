# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Dual **ESM** (`import`) and **CommonJS** (`require`) package exports with bundled TypeScript declaration files.
- Zero-dependency CLI (`json-to-fs-structure`) supporting JSON files, stdin (`-`), `--out`, `--stop-word`, `--ignore`, `--space-replace`, `--max-depth`, `--dry-run`, `--version`, and `--help`.
- `dryRun` option to validate paths and run procedures without writing to disk.
- `maxDepth` option to guard against overly deep directory nesting.
- Circular reference detection for cyclic `jsonObject` inputs (while allowing non-cyclic shared object references).
- `async` procedure and `async` callback support.
- JSDoc comments for all exported functions, option interfaces, and callback types.
- Cross-platform CI matrix (Linux, macOS, Windows across Node 20, 22, 24), coverage thresholds, Dependabot config, and npm build provenance on publish.

### Changed

- Switched directory creation from synchronous `fs.mkdirSync` to non-blocking `fs/promises` `mkdir(..., { recursive: true })` and stopped silently swallowing filesystem errors.
- Switched branch accumulator cloning from shallow `Object.assign` to `structuredClone` (with shallow-copy fallback for non-cloneable values) and preserved the accumulator when procedures return `void`.
- Normalized trailing path separators on `filePath`.
- Removed unused runtime dependencies (`hoek`, `mem`, `minimist`, `npm`) and `mocha`, updated all devDependencies to latest versions, and remediated all dependency advisories.
- Declared `engines.node >= 18.0.0`.

### Security

- Added path-traversal protection rejecting `.`, `..`, path separators (`/`, `\`), control characters/null bytes, resolved escapes outside `filePath`, and Windows-illegal characters, trailing dots/spaces, and reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`).

## [2.0.0] - 2026-06-19

### Changed

- Overhauled the project to TypeScript with compiled `dist/` output and type declarations.
