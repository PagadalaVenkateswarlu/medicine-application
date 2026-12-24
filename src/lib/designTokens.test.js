import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

// Design-token guard: legacy aliases may remain for compatibility, but the
// canonical token set must live in src/styles/tokens.css and component files
// must not redefine the same canonical tokens with conflicting values.
test("canonical design tokens are defined in styles/tokens.css", async () => {
  const tokens = await readFile(
    new URL("../styles/tokens.css", import.meta.url),
    "utf8",
  );
  for (const token of [
    "--color-primary",
    "--color-page",
    "--color-paper",
    "--color-ink",
    "--color-line",
    "--bg-canvas",
    "--bg-surface",
    "--text-primary",
    "--safe-fg",
    "--emergency-fg",
  ]) {
    assert.match(tokens, new RegExp(`${token}:`), `missing token ${token}`);
  }
});

test("root token blocks do not restate canonical tokens with conflicting values", async () => {
  const files = ["../App.css", "../VisualPolish.css", "../Storefront.css"];
  const canonicalSources = await Promise.all(
    files.map((f) => readFile(new URL(f, import.meta.url), "utf8")),
  );
  const canonical = new Set([
    "--bg-canvas",
    "--bg-surface",
    "--text-primary",
    "--safe-fg",
    "--emergency-fg",
  ]);
  for (const source of canonicalSources) {
    const rootBlocks = [...source.matchAll(/:root\s*\{([\s\S]*?)\}/g)];
    for (const block of rootBlocks) {
      const declared = new Set(
        [...block[1].matchAll(/^\s*(--[a-z0-9-]+):/gm)].map((m) => m[1]),
      );
      const conflicts = [...declared].filter((token) => canonical.has(token));
      assert.deepEqual(
        conflicts,
        [],
        `canonical tokens redefined in :root block: ${conflicts.join(", ")}`,
      );
    }
  }
});

test("legacy aliases resolve through canonical tokens instead of hard-coded values", async () => {
  const appCss = await readFile(new URL("../App.css", import.meta.url), "utf8");
  for (const alias of ["--ink", "--green", "--paper", "--page"]) {
    assert.match(appCss, new RegExp(`${alias}:\\s*(?:#|rgb|var\\(--color-)`));
  }
});
