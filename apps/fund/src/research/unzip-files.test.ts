import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, expect, it } from "vitest";
import { unzipFiles } from "./unzip-files.ts";

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "unzip-files-"));
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

it("writes each file except the skipped ones, with its bytes unchanged, and refuses a name that leaves the folder", async () => {
  const zip = join(folder, "data.zip");
  const infotable = `ACCESSION\tCUSIP\r\n${Array.from({ length: 5000 }, (_, index) => `A-${String(index)}\t00000000${String(index % 10)}`).join("\r\n")}\r\n`;
  writeFileSync(
    zip,
    zipSync({
      "COVERPAGE.tsv": strToU8("ACCESSION\tNAME\nA-1\tFirst\n"),
      "SIGNATURE.tsv": strToU8("ACCESSION\tNAME\nA-1\tNot written\n"),
      "INFOTABLE.tsv": strToU8(infotable),
    }),
  );
  const out = join(folder, "out");
  mkdirSync(out);

  expect(
    await unzipFiles(zip, out, { skip: (name) => name === "SIGNATURE.tsv" }),
  ).toEqual([
    { name: "COVERPAGE.tsv", size: 25 },
    { name: "INFOTABLE.tsv", size: Buffer.byteLength(infotable) },
  ]);
  expect(readdirSync(out).sort()).toEqual(["COVERPAGE.tsv", "INFOTABLE.tsv"]);
  expect(readFileSync(join(out, "INFOTABLE.tsv"), "utf8")).toBe(infotable);

  const unsafe = join(folder, "unsafe.zip");
  writeFileSync(unsafe, zipSync({ "../outside.tsv": strToU8("A\n") }));
  const other = join(folder, "other");
  mkdirSync(other);
  await expect(
    unzipFiles(unsafe, other, { skip: () => false }),
  ).rejects.toThrow("not a plain file name");
  expect(readdirSync(folder).sort()).toEqual([
    "data.zip",
    "other",
    "out",
    "unsafe.zip",
  ]);
});
