import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WorkspaceFileService, WorkspaceFsError } from "../src/index.js";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("@orbit/workspace-agent isolated filesystem service", () => {
  it("supports create, read, atomic revision-aware save, conflict check, move, and excluded search", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-studio-fs-"));
    tempDirs.push(root);
    const fsSvc = await WorkspaceFileService.create(root);

    const created = await fsSvc.createFile("src/app.ts", "export const v = 1;\n");
    const list = await fsSvc.listDirectory("src");
    expect(list.map((e) => e.name)).toEqual(["app.ts"]);

    const saved = await fsSvc.saveFile({
      path: "src/app.ts",
      content: "export const v = 2;\n",
      expectedRevision: created.revision,
    });
    expect(saved.revision).not.toBe(created.revision);

    // Stale revision must be rejected with FILE_CONFLICT
    await expect(
      fsSvc.saveFile({
        path: "src/app.ts",
        content: "export const v = 3;\n",
        expectedRevision: created.revision,
      }),
    ).rejects.toThrow(WorkspaceFsError);

    // Reject traversal and move into self
    await expect(fsSvc.readFile("../outside.txt")).rejects.toThrow("Invalid or escaping");
    await expect(fsSvc.moveEntry("src", "src/nested")).rejects.toThrow("descendant");

    // Excluded node_modules must not appear in search results
    await fs.mkdir(path.join(root, "node_modules/pkg"), { recursive: true });
    await fs.writeFile(path.join(root, "node_modules/pkg/index.js"), "needle_token");
    await fsSvc.createFile("src/note.txt", "contains needle_token here\n");
    const matches = await fsSvc.searchText({ query: "needle_token" });
    expect(matches).toHaveLength(1);
    expect(matches[0]?.path).toBe("src/note.txt");
  });
});
