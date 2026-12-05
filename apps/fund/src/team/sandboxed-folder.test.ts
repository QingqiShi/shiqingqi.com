import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { LIST, MAX_VERSIONED_BYTES } from "./sandboxed-folder.ts";

let dir: string | undefined;

afterEach(() => {
  if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
});

it("leaves a seat's virtual environment out of the listing, wherever the seat built it", () => {
  dir = mkdtempSync(path.join(tmpdir(), "fund-listing-"));
  execFileSync("python3", ["-m", "venv", "--without-pip", "env"], {
    cwd: dir,
  });
  mkdirSync(path.join(dir, "env", "lib", "tzdata"), { recursive: true });
  writeFileSync(path.join(dir, "env", "lib", "tzdata", "UTC"), "TZif2\0UTC");
  mkdirSync(path.join(dir, "scripts"));
  writeFileSync(path.join(dir, "scripts", "screen.py"), "import yfinance");
  writeFileSync(path.join(dir, "notes.md"), "notes");

  const listing = JSON.parse(
    execFileSync("python3", [
      "-I",
      "-B",
      "-c",
      LIST,
      dir,
      String(MAX_VERSIONED_BYTES),
    ]).toString("utf8"),
  ) as { files: { path: string }[]; skipped: string[] };

  expect(listing.files.map((file) => file.path).sort()).toEqual([
    "notes.md",
    "scripts/screen.py",
  ]);
  expect(listing.skipped).toEqual(["env"]);
});
