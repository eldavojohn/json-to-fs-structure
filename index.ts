import { mkdir } from "fs/promises";
import { isAbsolute, parse, relative, resolve, sep } from "path";

/**
 * Callback executed for each leaf directory (empty plain object `{}`) or when a
 * `stopWord` is encountered.
 */
export type LeafProcedure<T = unknown> = (
  filePath: string,
  accumulator: T,
  value: unknown,
  property: string,
) => void | Promise<void>;

/**
 * Callback executed for each non-leaf directory (object or array with child keys).
 * Returning a defined value replaces the accumulator passed to descendant directories.
 */
export type NonLeafProcedure<T = unknown> = (
  filePath: string,
  accumulator: T,
  value: unknown,
  property: string,
) => T | void | Promise<T | void>;

/**
 * Callback executed for both leaf and non-leaf directories.
 * Returning a defined value replaces the accumulator passed to descendant directories.
 */
export type Procedure<T = unknown> = (
  filePath: string,
  accumulator: T,
  value: unknown,
  property: string,
) => T | void | Promise<T | void>;

/**
 * Internal bundle of directory procedures and the current branch accumulator.
 */
export interface ExecutorObject<T> {
  leafProcedure?: LeafProcedure<T>;
  nonLeafProcedure?: NonLeafProcedure<T>;
  procedure?: Procedure<T>;
  accumulator?: T;
}

/**
 * Base options shared across all `jsonToFs*` functions.
 */
export interface JsonToFsStructureOptions {
  /** JSON-like object or array whose keys define the directory hierarchy. */
  jsonObject: unknown;
  /** Base output directory path. Defaults to `"."`. */
  filePath?: string;
  /** Optional callback invoked after traversal finishes. */
  callback?: () => void | Promise<void>;
  /** Key name (or list of key names) at which traversal stops descending. */
  stopWord?: string | string[];
  /** Replacement string for spaces in generated directory names. */
  spaceReplace?: string;
  /** Key names to skip completely (no directory created and no procedure invoked). */
  ignoredWords?: string[];
  /** When `true`, validates paths and runs procedures without creating directories on disk. */
  dryRun?: boolean;
  /** Optional maximum directory nesting depth allowed before throwing an error. */
  maxDepth?: number;
}

/**
 * Options for {@link jsonToFsWithLeafFunction}.
 */
export interface JsonToFsWithLeafFunctionOptions<
  T = unknown,
> extends JsonToFsStructureOptions {
  /** Procedure invoked on each leaf directory and on `stopWord` matches. */
  leafProcedure?: LeafProcedure<T>;
  /** Initial accumulator value cloned and passed down each branch. */
  context?: T;
}

/**
 * Options for {@link jsonToFsWithNonLeafFunction}.
 */
export interface JsonToFsWithNonLeafFunctionOptions<
  T = unknown,
> extends JsonToFsStructureOptions {
  /** Procedure invoked on each non-leaf directory before descending into its children. */
  nonLeafProcedure?: NonLeafProcedure<T>;
  /** Initial accumulator value cloned and passed down each branch. */
  context?: T;
}

/**
 * Options for {@link jsonToFsWithFunction}.
 */
export interface JsonToFsWithFunctionOptions<
  T = unknown,
> extends JsonToFsStructureOptions {
  /** Procedure invoked on every created directory (both non-leaf and leaf). */
  procedure?: Procedure<T>;
  /** Initial accumulator value cloned and passed down each branch. */
  context?: T;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== "object") {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const isLeaf = (testNode: unknown): boolean =>
  isPlainObject(testNode) && Object.keys(testNode).length === 0;

const isEqualOrIsInArray = (
  property: string,
  stopWord: string | string[] | undefined,
): boolean =>
  !!stopWord &&
  (property === stopWord ||
    (Array.isArray(stopWord) && stopWord.includes(property)));

const normalizeBasePath = (filePath: string): string => {
  const root = parse(filePath).root;
  let normalized = filePath;
  while (
    normalized.length > root.length &&
    (normalized.endsWith("/") || normalized.endsWith("\\"))
  ) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
};

const cloneAccumulator = <T>(acc: T | undefined): T => {
  if (acc === undefined) {
    return {} as T;
  }
  try {
    return structuredClone(acc);
  } catch {
    if (acc !== null && typeof acc === "object") {
      return (Array.isArray(acc) ? [...acc] : { ...acc }) as T;
    }
    return acc;
  }
};

const WINDOWS_ILLEGAL_CHARS = /[<>:"|?*\x00-\x1f]/;
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

const buildSafeChildPath = (
  parentPath: string,
  rootResolvedPath: string,
  property: string,
  spaceReplace: string | undefined,
): string => {
  const segment = spaceReplace
    ? property.replace(/ /g, spaceReplace)
    : property;

  if (
    !segment ||
    segment === "." ||
    segment === ".." ||
    segment.includes("/") ||
    segment.includes("\\") ||
    WINDOWS_ILLEGAL_CHARS.test(segment) ||
    segment.endsWith(".") ||
    segment.endsWith(" ") ||
    WINDOWS_RESERVED_NAME.test(segment)
  ) {
    throw new Error(`Invalid directory name: "${property}"`);
  }

  const newPath = parentPath.endsWith(sep)
    ? `${parentPath}${segment}`
    : `${parentPath}${sep}${segment}`;
  const resolvedParent = resolve(parentPath);
  const resolvedChild = resolve(resolvedParent, segment);
  const relFromParent = relative(resolvedParent, resolvedChild);
  const relFromRoot = relative(rootResolvedPath, resolvedChild);

  if (
    !relFromParent ||
    relFromParent.startsWith("..") ||
    isAbsolute(relFromParent) ||
    !relFromRoot ||
    relFromRoot.startsWith("..") ||
    isAbsolute(relFromRoot)
  ) {
    throw new Error(`Path traversal detected for property: "${property}"`);
  }

  return newPath;
};

const validateMaxDepth = (maxDepth: number | undefined): void => {
  if (maxDepth !== undefined && (!Number.isInteger(maxDepth) || maxDepth < 0)) {
    throw new Error("maxDepth must be a non-negative integer");
  }
};

const levelPropertiesToDirectories = async <T>(
  obj: unknown,
  filePath: string,
  rootResolvedPath: string,
  stopWord: string | string[] | undefined,
  ignoredWords: string[],
  spaceReplace: string | undefined,
  dryRun: boolean,
  maxDepth: number | undefined,
  currentDepth: number,
  ancestors: Set<object>,
  executorObject: ExecutorObject<T> = {},
): Promise<void> => {
  if (obj && (typeof obj === "string" || obj instanceof String)) {
    return;
  }
  if (!obj || typeof obj !== "object") {
    return;
  }

  if (ancestors.has(obj)) {
    throw new Error("Circular reference detected in jsonObject");
  }
  ancestors.add(obj);

  const { leafProcedure, nonLeafProcedure, procedure, accumulator } =
    executorObject;

  try {
    if (Array.isArray(obj)) {
      for (const arrayObject of obj) {
        await levelPropertiesToDirectories(
          arrayObject,
          filePath,
          rootResolvedPath,
          stopWord,
          ignoredWords,
          spaceReplace,
          dryRun,
          maxDepth,
          currentDepth,
          ancestors,
          {
            leafProcedure,
            nonLeafProcedure,
            procedure,
            accumulator,
          },
        );
      }
      return;
    }

    const objRecord = obj as Record<string, unknown>;
    const fields = Object.keys(objRecord);

    for (const property of fields) {
      if (
        !isEqualOrIsInArray(property, stopWord) &&
        !ignoredWords.includes(property)
      ) {
        const nextDepth = currentDepth + 1;
        if (maxDepth !== undefined && nextDepth > maxDepth) {
          throw new Error(`Maximum depth of ${maxDepth} exceeded`);
        }

        const newPath = buildSafeChildPath(
          filePath,
          rootResolvedPath,
          property,
          spaceReplace,
        );
        let accumulatorCopy = cloneAccumulator(accumulator);

        if (!dryRun) {
          await mkdir(newPath, { recursive: true });
        }

        const value = objRecord[property];

        if (
          value &&
          typeof value === "object" &&
          Object.keys(value).length > 0
        ) {
          if (nonLeafProcedure) {
            const result = await nonLeafProcedure(
              newPath,
              accumulatorCopy,
              value,
              property,
            );
            if (result !== undefined) {
              accumulatorCopy = result;
            }
          }
          if (procedure) {
            const result = await procedure(
              newPath,
              accumulatorCopy,
              value,
              property,
            );
            if (result !== undefined) {
              accumulatorCopy = result;
            }
          }
          await levelPropertiesToDirectories(
            value,
            newPath,
            rootResolvedPath,
            stopWord,
            ignoredWords,
            spaceReplace,
            dryRun,
            maxDepth,
            nextDepth,
            ancestors,
            {
              leafProcedure,
              nonLeafProcedure,
              procedure,
              accumulator: accumulatorCopy,
            },
          );
        } else {
          if (leafProcedure && isLeaf(value)) {
            await leafProcedure(newPath, accumulatorCopy, value, property);
          }
          if (procedure && isLeaf(value)) {
            const result = await procedure(
              newPath,
              accumulatorCopy,
              value,
              property,
            );
            if (result !== undefined) {
              accumulatorCopy = result;
            }
          }
        }
      } else if (!ignoredWords.includes(property)) {
        if (leafProcedure) {
          const value = objRecord[property];
          const stopPath = filePath.endsWith(sep)
            ? filePath
            : `${filePath}${sep}`;
          await leafProcedure(
            stopPath,
            cloneAccumulator(accumulator),
            value,
            property,
          );
        }
      }
    }
  } finally {
    ancestors.delete(obj);
  }
};

/**
 * Recursively creates a directory structure matching the keys of `jsonObject`.
 *
 * @throws {Error} If any property name is invalid or attempts path traversal,
 *   if a circular reference or `maxDepth` limit is encountered, or if a
 *   filesystem operation fails.
 */
export async function jsonToFsStructure({
  jsonObject,
  filePath = ".",
  callback,
  stopWord,
  spaceReplace,
  ignoredWords = [],
  dryRun = false,
  maxDepth,
}: JsonToFsStructureOptions): Promise<void> {
  validateMaxDepth(maxDepth);
  const normalizedBase = normalizeBasePath(filePath);
  await levelPropertiesToDirectories(
    jsonObject,
    normalizedBase,
    resolve(normalizedBase),
    stopWord,
    ignoredWords,
    spaceReplace,
    dryRun,
    maxDepth,
    0,
    new Set(),
  );
  if (callback) {
    await callback();
  }
}

/**
 * Creates a directory structure from `jsonObject` and invokes `leafProcedure`
 * on every leaf directory (`{}`) as well as any matched `stopWord`.
 *
 * @throws {Error} If any property name is invalid or attempts path traversal,
 *   if a circular reference or `maxDepth` limit is encountered, or if a
 *   filesystem operation fails.
 */
export async function jsonToFsWithLeafFunction<T = unknown>({
  jsonObject,
  leafProcedure = () => {},
  context = {} as T,
  filePath = ".",
  callback,
  stopWord,
  spaceReplace,
  ignoredWords = [],
  dryRun = false,
  maxDepth,
}: JsonToFsWithLeafFunctionOptions<T>): Promise<void> {
  validateMaxDepth(maxDepth);
  const normalizedBase = normalizeBasePath(filePath);
  await levelPropertiesToDirectories(
    jsonObject,
    normalizedBase,
    resolve(normalizedBase),
    stopWord,
    ignoredWords,
    spaceReplace,
    dryRun,
    maxDepth,
    0,
    new Set(),
    {
      leafProcedure,
      accumulator: context,
    },
  );
  if (callback) {
    await callback();
  }
}

/**
 * Creates a directory structure from `jsonObject` and invokes `nonLeafProcedure`
 * on every non-leaf directory before descending into its children.
 *
 * @throws {Error} If any property name is invalid or attempts path traversal,
 *   if a circular reference or `maxDepth` limit is encountered, or if a
 *   filesystem operation fails.
 */
export async function jsonToFsWithNonLeafFunction<T = unknown>({
  jsonObject,
  nonLeafProcedure = () => {},
  context = {} as T,
  filePath = ".",
  callback,
  stopWord,
  spaceReplace,
  ignoredWords = [],
  dryRun = false,
  maxDepth,
}: JsonToFsWithNonLeafFunctionOptions<T>): Promise<void> {
  validateMaxDepth(maxDepth);
  const normalizedBase = normalizeBasePath(filePath);
  await levelPropertiesToDirectories(
    jsonObject,
    normalizedBase,
    resolve(normalizedBase),
    stopWord,
    ignoredWords,
    spaceReplace,
    dryRun,
    maxDepth,
    0,
    new Set(),
    {
      nonLeafProcedure,
      accumulator: context,
    },
  );
  if (callback) {
    await callback();
  }
}

/**
 * Creates a directory structure from `jsonObject` and invokes `procedure`
 * on every created directory (both non-leaf and leaf).
 *
 * @throws {Error} If any property name is invalid or attempts path traversal,
 *   if a circular reference or `maxDepth` limit is encountered, or if a
 *   filesystem operation fails.
 */
export async function jsonToFsWithFunction<T = unknown>({
  jsonObject,
  procedure = () => {},
  context = {} as T,
  filePath = ".",
  callback,
  stopWord,
  spaceReplace,
  ignoredWords = [],
  dryRun = false,
  maxDepth,
}: JsonToFsWithFunctionOptions<T>): Promise<void> {
  validateMaxDepth(maxDepth);
  const normalizedBase = normalizeBasePath(filePath);
  await levelPropertiesToDirectories(
    jsonObject,
    normalizedBase,
    resolve(normalizedBase),
    stopWord,
    ignoredWords,
    spaceReplace,
    dryRun,
    maxDepth,
    0,
    new Set(),
    {
      procedure,
      accumulator: context,
    },
  );
  if (callback) {
    await callback();
  }
}
