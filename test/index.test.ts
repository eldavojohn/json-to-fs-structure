import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  jsonToFsStructure,
  jsonToFsWithLeafFunction,
  jsonToFsWithNonLeafFunction,
  jsonToFsWithFunction,
  JsonToFsStructureOptions,
  JsonToFsWithLeafFunctionOptions,
  JsonToFsWithNonLeafFunctionOptions,
  JsonToFsWithFunctionOptions,
} from "../index";

describe("json-to-fs-structure", () => {
  let tmpDir: string;

  const expectDir = (...segments: string[]) => {
    const fullPath = path.join(tmpDir, ...segments);
    expect(fs.existsSync(fullPath)).toBe(true);
    expect(fs.statSync(fullPath).isDirectory()).toBe(true);
  };

  const expectNotExists = (...segments: string[]) => {
    expect(fs.existsSync(path.join(tmpDir, ...segments))).toBe(false);
  };

  const normalizePaths = (paths: string[]) =>
    paths.map((p) => p.replace(tmpDir, ".").split(path.sep).join("/"));

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "json-to-fs-structure-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const complexJson = () => ({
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
  });

  describe("jsonToFsStructure", () => {
    it("should produce a simple directory with a first layer object", async () => {
      let callbackCalled = false;
      const options: JsonToFsStructureOptions = {
        jsonObject: {
          testDirectoryField: {},
        },
        filePath: tmpDir,
        callback: () => {
          callbackCalled = true;
          expectDir("testDirectoryField");
        },
      };
      await jsonToFsStructure(options);
      expect(callbackCalled).toBe(true);
    });

    it("should produce a simple directory with a first layer object with siblings", async () => {
      const options: JsonToFsStructureOptions = {
        jsonObject: {
          testDirectoryField0: {},
          testDirectoryField1: {},
          testDirectoryField2: {},
        },
        filePath: tmpDir,
      };
      await jsonToFsStructure(options);
      expectDir("testDirectoryField0");
      expectDir("testDirectoryField1");
      expectDir("testDirectoryField2");
    });

    it("should produce a nested directory structure", async () => {
      const options: JsonToFsStructureOptions = {
        jsonObject: {
          testDirectoryField3: { innerTestField: {} },
        },
        filePath: tmpDir,
      };
      await jsonToFsStructure(options);
      expectDir("testDirectoryField3", "innerTestField");
    });

    it("should produce a nested directory structure when there is an array of objects", async () => {
      const options: JsonToFsStructureOptions = {
        jsonObject: {
          testArrayField5: [
            { somedir: {} },
            { anotherdir: {} },
            { andanotherdir: {} },
          ],
        },
        filePath: tmpDir,
      };
      await jsonToFsStructure(options);
      expectDir("testArrayField5", "somedir");
      expectDir("testArrayField5", "anotherdir");
      expectDir("testArrayField5", "andanotherdir");
    });

    it("should produce a nested deep complex directory structure", async () => {
      const options: JsonToFsStructureOptions = {
        jsonObject: complexJson(),
        filePath: tmpDir,
      };
      await jsonToFsStructure(options);
      expectDir("testArrayField5", "somedir");
      expectDir("testArrayField5", "anotherdir");
      expectDir("testArrayField5", "andanotherdir");
      expectDir("testArrayField5", "andanotherdir", "interiorone");
      expectDir(
        "testArrayField5",
        "andanotherdir",
        "interiorone",
        "interiortwo",
      );
      expectDir(
        "testArrayField5",
        "andanotherdir",
        "interiorone",
        "interiortwo",
        "interiorthree",
      );
      expectDir(
        "testArrayField5",
        "andanotherdir",
        "interiorone",
        "interiortwo",
        "interiorthree",
        "interiorfour",
      );
      expectDir(
        "testArrayField5",
        "andanotherdir",
        "interiorone",
        "interiortwo",
        "interiorthree",
        "interiorfive",
      );
    });

    it("should replace spaces in directory names when spaceReplace is set", async () => {
      await jsonToFsStructure({
        jsonObject: {
          "my root dir": {
            "nested child dir": {},
          },
        },
        filePath: tmpDir,
        spaceReplace: "-",
      });
      expectDir("my-root-dir", "nested-child-dir");
    });

    it("should create missing base filePath directories automatically", async () => {
      const nestedBase = path.join(tmpDir, "missing", "parent");
      await jsonToFsStructure({
        jsonObject: { leaf: {} },
        filePath: nestedBase,
      });
      expectDir("missing", "parent", "leaf");
    });

    it("should support an async callback", async () => {
      const events: string[] = [];
      await jsonToFsStructure({
        jsonObject: { asyncDir: {} },
        filePath: tmpDir,
        callback: async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
          events.push("callback-done");
        },
      });
      expect(events).toEqual(["callback-done"]);
      expectDir("asyncDir");
    });

    it("should handle primitive, null, and undefined inputs without creating directories", async () => {
      await jsonToFsStructure({
        jsonObject: "just a string",
        filePath: tmpDir,
      });
      await jsonToFsStructure({ jsonObject: null, filePath: tmpDir });
      await jsonToFsStructure({ jsonObject: undefined, filePath: tmpDir });
      await jsonToFsStructure({ jsonObject: 42, filePath: tmpDir });
      expect(fs.readdirSync(tmpDir)).toEqual([]);
    });

    it("should handle existing directories without failing", async () => {
      fs.mkdirSync(path.join(tmpDir, "existing"));
      await jsonToFsStructure({
        jsonObject: { existing: { child: {} } },
        filePath: tmpDir,
      });
      expectDir("existing", "child");
    });
  });

  describe("jsonToFsWithLeafFunction", () => {
    it("should produce a nested deep complex directory structure and execute the procedure on leaves", async () => {
      const endpoints: string[] = [];
      const options: JsonToFsWithLeafFunctionOptions = {
        jsonObject: complexJson(),
        filePath: tmpDir,
        leafProcedure: (filePath) => {
          endpoints.push(filePath);
        },
      };
      await jsonToFsWithLeafFunction(options);

      expectDir("testArrayField5", "somedir");
      expectDir("testArrayField5", "anotherdir");
      expectDir(
        "testArrayField5",
        "andanotherdir",
        "interiorone",
        "interiortwo",
        "interiorthree",
        "interiorfour",
      );
      expectDir(
        "testArrayField5",
        "andanotherdir",
        "interiorone",
        "interiortwo",
        "interiorthree",
        "interiorfive",
      );
      expect(normalizePaths(endpoints)).toEqual([
        "./testArrayField5/somedir",
        "./testArrayField5/anotherdir",
        "./testArrayField5/andanotherdir/interiorone/interiortwo/interiorthree/interiorfour",
        "./testArrayField5/andanotherdir/interiorone/interiortwo/interiorthree/interiorfive",
      ]);
    });

    it("should produce a nested directory not past a stop word with a leaf function", async () => {
      const endpoints: string[] = [];
      const options: JsonToFsWithLeafFunctionOptions = {
        jsonObject: complexJson(),
        leafProcedure: (filePath) => {
          endpoints.push(filePath);
        },
        filePath: tmpDir,
        stopWord: "interiorone",
      };
      await jsonToFsWithLeafFunction(options);

      expectDir("testArrayField5", "somedir");
      expectDir("testArrayField5", "anotherdir");
      expectDir("testArrayField5", "andanotherdir");
      expectNotExists("testArrayField5", "andanotherdir", "interiorone");
      expect(normalizePaths(endpoints)).toEqual([
        "./testArrayField5/somedir",
        "./testArrayField5/anotherdir",
        "./testArrayField5/andanotherdir/",
      ]);
    });

    it("should support an array of stop words", async () => {
      const endpoints: string[] = [];
      await jsonToFsWithLeafFunction({
        jsonObject: complexJson(),
        leafProcedure: (filePath) => {
          endpoints.push(filePath);
        },
        filePath: tmpDir,
        stopWord: ["anotherdir", "interiorone"],
      });

      expectDir("testArrayField5", "somedir");
      expectNotExists("testArrayField5", "anotherdir");
      expectDir("testArrayField5", "andanotherdir");
      expectNotExists("testArrayField5", "andanotherdir", "interiorone");
      expect(normalizePaths(endpoints)).toEqual([
        "./testArrayField5/somedir",
        "./testArrayField5/",
        "./testArrayField5/andanotherdir/",
      ]);
    });

    it("should await async leafProcedure calls", async () => {
      const createdFiles: string[] = [];
      await jsonToFsWithLeafFunction({
        jsonObject: { a: { b: {} }, c: {} },
        filePath: tmpDir,
        leafProcedure: async (dirPath, _acc, _val, prop) => {
          const file = path.join(dirPath, `${prop}.txt`);
          await fs.promises.writeFile(file, prop);
          createdFiles.push(prop);
        },
      });
      expect(createdFiles).toEqual(["b", "c"]);
      expect(
        fs.readFileSync(path.join(tmpDir, "a", "b", "b.txt"), "utf8"),
      ).toBe("b");
      expect(fs.readFileSync(path.join(tmpDir, "c", "c.txt"), "utf8")).toBe(
        "c",
      );
    });
  });

  describe("jsonToFsWithNonLeafFunction", () => {
    it("should produce a nested deep complex directory structure and execute the procedure on non leaves", async () => {
      const endpoints: string[] = [];
      const options: JsonToFsWithNonLeafFunctionOptions = {
        jsonObject: complexJson(),
        nonLeafProcedure: (filePath) => {
          endpoints.push(filePath);
        },
        filePath: tmpDir,
        context: {},
      };
      await jsonToFsWithNonLeafFunction(options);

      expectDir(
        "testArrayField5",
        "andanotherdir",
        "interiorone",
        "interiortwo",
        "interiorthree",
        "interiorfour",
      );
      expect(normalizePaths(endpoints)).toEqual([
        "./testArrayField5",
        "./testArrayField5/andanotherdir",
        "./testArrayField5/andanotherdir/interiorone",
        "./testArrayField5/andanotherdir/interiorone/interiortwo",
        "./testArrayField5/andanotherdir/interiorone/interiortwo/interiorthree",
      ]);
    });

    it("should deep-clone accumulator across sibling branches and preserve it when returning void", async () => {
      interface Context {
        depth: number;
        trail: string[];
      }
      const seen: Record<string, Context> = {};

      await jsonToFsWithNonLeafFunction<Context>({
        jsonObject: {
          root: {
            branchA: { leafA: {} },
            branchB: { leafB: {} },
          },
        },
        filePath: tmpDir,
        context: { depth: 0, trail: [] },
        nonLeafProcedure: (_filePath, acc, _val, prop) => {
          acc.depth += 1;
          acc.trail.push(prop);
          seen[prop] = { depth: acc.depth, trail: [...acc.trail] };
          // Intentionally return void on "root" to ensure accumulator isn't reset to undefined
          if (prop !== "root") {
            return acc;
          }
        },
      });

      expect(seen.root).toEqual({ depth: 1, trail: ["root"] });
      expect(seen.branchA).toEqual({ depth: 2, trail: ["root", "branchA"] });
      expect(seen.branchB).toEqual({ depth: 2, trail: ["root", "branchB"] });
    });

    it("should preserve primitive accumulator types", async () => {
      const depths: Record<string, number> = {};
      await jsonToFsWithNonLeafFunction<number>({
        jsonObject: { a: { b: { c: {} } } },
        filePath: tmpDir,
        context: 0,
        nonLeafProcedure: (_filePath, depth, _val, prop) => {
          const next = depth + 1;
          depths[prop] = next;
          return next;
        },
      });
      expect(depths).toEqual({ a: 1, b: 2 });
    });
  });

  describe("jsonToFsWithFunction", () => {
    it("should produce a nested deep complex directory structure and execute the procedure on everything", async () => {
      const endpoints: string[] = [];
      const options: JsonToFsWithFunctionOptions = {
        jsonObject: complexJson(),
        procedure: (filePath) => {
          endpoints.push(filePath);
        },
        filePath: tmpDir,
        context: {},
      };
      await jsonToFsWithFunction(options);

      expectDir("testArrayField5", "somedir");
      expectDir("testArrayField5", "anotherdir");
      expectDir(
        "testArrayField5",
        "andanotherdir",
        "interiorone",
        "interiortwo",
        "interiorthree",
        "interiorfour",
      );
      expectDir(
        "testArrayField5",
        "andanotherdir",
        "interiorone",
        "interiortwo",
        "interiorthree",
        "interiorfive",
      );
      expect(normalizePaths(endpoints)).toEqual([
        "./testArrayField5",
        "./testArrayField5/somedir",
        "./testArrayField5/anotherdir",
        "./testArrayField5/andanotherdir",
        "./testArrayField5/andanotherdir/interiorone",
        "./testArrayField5/andanotherdir/interiorone/interiortwo",
        "./testArrayField5/andanotherdir/interiorone/interiortwo/interiorthree",
        "./testArrayField5/andanotherdir/interiorone/interiortwo/interiorthree/interiorfour",
        "./testArrayField5/andanotherdir/interiorone/interiortwo/interiorthree/interiorfive",
      ]);
    });

    it("should not go below the stop word andanotherdir provided", async () => {
      const endpoints: string[] = [];
      const options: JsonToFsWithFunctionOptions = {
        jsonObject: complexJson(),
        procedure: (filePath) => {
          endpoints.push(filePath);
        },
        filePath: tmpDir,
        context: {},
        stopWord: "andanotherdir",
      };
      await jsonToFsWithFunction(options);

      expectDir("testArrayField5", "somedir");
      expectDir("testArrayField5", "anotherdir");
      expectNotExists("testArrayField5", "andanotherdir");
      expect(normalizePaths(endpoints)).toEqual([
        "./testArrayField5",
        "./testArrayField5/somedir",
        "./testArrayField5/anotherdir",
      ]);
    });

    it("should not do anything with ignored words like meta", async () => {
      const endpoints: string[] = [];
      const options: JsonToFsWithFunctionOptions = {
        jsonObject: {
          testArrayField5: [
            { somedir: { meta: {}, apple: {} } },
            { anotherdir: {} },
            {
              meta: { somethingweird: {} },
              andanotherdir: {
                interiorone: {
                  interiortwo: {
                    apple: { dontdonothing: {} },
                    interiorthree: [{ interiorfour: {} }, { interiorfive: {} }],
                  },
                },
              },
            },
          ],
        },
        procedure: (filePath) => {
          endpoints.push(filePath);
        },
        filePath: tmpDir,
        context: {},
        ignoredWords: ["meta", "apple"],
        stopWord: "interiorthree",
      };
      await jsonToFsWithFunction(options);

      expectDir("testArrayField5", "somedir");
      expectDir("testArrayField5", "anotherdir");
      expectDir(
        "testArrayField5",
        "andanotherdir",
        "interiorone",
        "interiortwo",
      );
      expectNotExists("testArrayField5", "meta");
      expectNotExists("testArrayField5", "somedir", "meta");
      expectNotExists("testArrayField5", "somedir", "apple");
      expectNotExists(
        "testArrayField5",
        "andanotherdir",
        "interiorone",
        "interiortwo",
        "apple",
      );
      expectNotExists(
        "testArrayField5",
        "andanotherdir",
        "interiorone",
        "interiortwo",
        "interiorthree",
      );
      expect(normalizePaths(endpoints)).toEqual([
        "./testArrayField5",
        "./testArrayField5/somedir",
        "./testArrayField5/anotherdir",
        "./testArrayField5/andanotherdir",
        "./testArrayField5/andanotherdir/interiorone",
        "./testArrayField5/andanotherdir/interiorone/interiortwo",
      ]);
    });
  });

  describe("security and error handling", () => {
    it.each([
      "..",
      ".",
      "../escape",
      "a/b",
      "a\\b",
      "",
      "bad\0name",
      "bad:name",
      "bad*name",
      "bad?name",
      "bad<name>",
      'bad"name',
      "bad|name",
      "trailing.",
      "trailing ",
      "CON",
      "nul.txt",
      "COM1",
      "lpt9",
    ])('should reject unsafe directory key "%s"', async (badKey) => {
      await expect(
        jsonToFsStructure({
          jsonObject: { [badKey]: {} },
          filePath: tmpDir,
        }),
      ).rejects.toThrow(/Invalid directory name|Path traversal detected/);
    });

    it("should reject spaceReplace values that introduce path separators", async () => {
      await expect(
        jsonToFsStructure({
          jsonObject: { "foo bar": {} },
          filePath: tmpDir,
          spaceReplace: "/",
        }),
      ).rejects.toThrow(/Invalid directory name/);
    });

    it("should surface filesystem errors instead of silently swallowing them", async () => {
      const blockingFile = path.join(tmpDir, "blocked");
      fs.writeFileSync(blockingFile, "not a directory");

      await expect(
        jsonToFsStructure({
          jsonObject: { blocked: {} },
          filePath: tmpDir,
        }),
      ).rejects.toThrow();
    });

    it("should detect circular object and array references", async () => {
      const cyclicObj: Record<string, unknown> = {};
      cyclicObj.self = cyclicObj;

      await expect(
        jsonToFsStructure({
          jsonObject: cyclicObj,
          filePath: tmpDir,
          dryRun: true,
        }),
      ).rejects.toThrow(/Circular reference detected/);

      const cyclicArr: unknown[] = [];
      cyclicArr.push(cyclicArr);

      await expect(
        jsonToFsStructure({
          jsonObject: { root: cyclicArr },
          filePath: tmpDir,
          dryRun: true,
        }),
      ).rejects.toThrow(/Circular reference detected/);
    });

    it("should allow non-cyclic shared object references across sibling branches", async () => {
      const sharedSubtree = { shared: {} };
      await jsonToFsStructure({
        jsonObject: {
          branchA: sharedSubtree,
          branchB: sharedSubtree,
        },
        filePath: tmpDir,
      });

      expectDir("branchA", "shared");
      expectDir("branchB", "shared");
    });

    it("should enforce maxDepth when configured and validate invalid maxDepth values", async () => {
      await jsonToFsStructure({
        jsonObject: { level1: { level2: {} } },
        filePath: tmpDir,
        maxDepth: 2,
      });
      expectDir("level1", "level2");

      await expect(
        jsonToFsStructure({
          jsonObject: { a: { b: { c: {} } } },
          filePath: tmpDir,
          dryRun: true,
          maxDepth: 2,
        }),
      ).rejects.toThrow(/Maximum depth of 2 exceeded/);

      await expect(
        jsonToFsStructure({
          jsonObject: { a: {} },
          filePath: tmpDir,
          dryRun: true,
          maxDepth: -1,
        }),
      ).rejects.toThrow(/maxDepth must be a non-negative integer/);

      await expect(
        jsonToFsStructure({
          jsonObject: { a: {} },
          filePath: tmpDir,
          dryRun: true,
          maxDepth: 1.5,
        }),
      ).rejects.toThrow(/maxDepth must be a non-negative integer/);
    });
  });

  describe("dryRun, path normalization, and edge cases", () => {
    it("should validate and execute procedures without creating directories when dryRun is true", async () => {
      const visited: string[] = [];
      await jsonToFsWithFunction({
        jsonObject: { root: { child: {} } },
        filePath: tmpDir,
        dryRun: true,
        procedure: (dirPath) => {
          visited.push(dirPath);
        },
      });

      expect(normalizePaths(visited)).toEqual(["./root", "./root/child"]);
      expectNotExists("root");
    });

    it("should still reject unsafe directory names in dryRun mode", async () => {
      await expect(
        jsonToFsStructure({
          jsonObject: { "../evil": {} },
          filePath: tmpDir,
          dryRun: true,
        }),
      ).rejects.toThrow(/Invalid directory name|Path traversal detected/);
    });

    it("should normalize trailing separators on filePath without producing double separators", async () => {
      const visited: string[] = [];
      await jsonToFsWithLeafFunction({
        jsonObject: { parent: { child: {}, stopHere: { ignored: {} } } },
        filePath: `${tmpDir}${path.sep}${path.sep}`,
        stopWord: "stopHere",
        leafProcedure: (dirPath) => {
          visited.push(dirPath);
        },
      });

      expect(visited.every((p) => !p.includes(`${path.sep}${path.sep}`))).toBe(
        true,
      );
      expect(normalizePaths(visited)).toEqual(["./parent/child", "./parent/"]);
      expectDir("parent", "child");
    });

    it("should handle non-cloneable contexts containing functions via shallow-copy fallback", async () => {
      const calls: string[] = [];
      const logger = (msg: string) => calls.push(msg);

      await jsonToFsWithNonLeafFunction({
        jsonObject: { a: { b: {} } },
        filePath: tmpDir,
        context: { log: logger },
        nonLeafProcedure: (_dirPath, acc, _val, prop) => {
          acc.log(prop);
        },
      });

      const arrayContextCalls: string[] = [];
      await jsonToFsWithNonLeafFunction<Array<() => string>>({
        jsonObject: { x: { y: {} } },
        filePath: tmpDir,
        context: [() => "ok"],
        nonLeafProcedure: (_dirPath, acc, _val, prop) => {
          arrayContextCalls.push(`${prop}:${acc[0]()}`);
        },
      });

      const fnCalls: string[] = [];
      await jsonToFsWithNonLeafFunction<(name: string) => void>({
        jsonObject: { p: { q: {} } },
        filePath: tmpDir,
        context: (name: string) => fnCalls.push(name),
        nonLeafProcedure: (_dirPath, fn, _val, prop) => {
          fn(prop);
        },
      });

      expect(calls).toEqual(["a"]);
      expect(arrayContextCalls).toEqual(["x:ok"]);
      expect(fnCalls).toEqual(["p"]);
    });

    it("should support null-prototype leaf objects and default procedures/callbacks", async () => {
      const nullProtoLeaf = Object.create(null) as Record<string, unknown>;
      const leafSeen: string[] = [];
      const callbacks: string[] = [];

      await jsonToFsWithLeafFunction({
        jsonObject: { a: nullProtoLeaf },
        filePath: tmpDir,
        leafProcedure: (_dirPath, _acc, _val, prop) => {
          leafSeen.push(prop);
        },
        callback: () => {
          callbacks.push("leaf");
        },
      });

      await jsonToFsWithLeafFunction({
        jsonObject: { defaultLeaf: {} },
        filePath: tmpDir,
      });

      await jsonToFsWithNonLeafFunction({
        jsonObject: { defaultNonLeaf: { child: {} } },
        filePath: tmpDir,
        callback: () => {
          callbacks.push("nonLeaf");
        },
      });

      await jsonToFsWithFunction({
        jsonObject: { defaultFn: { child: {} } },
        filePath: tmpDir,
        callback: () => {
          callbacks.push("fn");
        },
      });

      expect(leafSeen).toEqual(["a"]);
      expect(callbacks).toEqual(["leaf", "nonLeaf", "fn"]);
      expectDir("a");
      expectDir("defaultLeaf");
      expectDir("defaultNonLeaf", "child");
      expectDir("defaultFn", "child");
    });

    it("should propagate return value from leaf procedure in jsonToFsWithFunction", async () => {
      const results: string[] = [];
      await jsonToFsWithFunction<{ seen: string[] }>({
        jsonObject: { parent: { leaf: {} } },
        filePath: tmpDir,
        context: { seen: [] },
        procedure: (_dirPath, acc, _val, prop) => {
          const next = { seen: [...acc.seen, prop] };
          results.push(next.seen.join(">"));
          return next;
        },
      });
      expect(results).toEqual(["parent", "parent>leaf"]);
    });
  });
});
