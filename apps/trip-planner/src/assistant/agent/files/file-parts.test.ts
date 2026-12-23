import { PDFDocument } from "@cantoo/pdf-lib";
import { expect, it } from "vitest";
import { ToolDenied } from "../agent-tool.ts";
import { fileParts } from "./file-parts.ts";

async function pdf(pages: number) {
  const document = await PDFDocument.create();
  for (let page = 0; page < pages; page += 1) document.addPage([200, 200]);
  return document.save();
}

const text = (content: string) => new TextEncoder().encode(content);

it("reads a text in ranges that meet end to end, and never cuts an emoji in two", () => {
  const content = `ab😀cd`;
  const info = { name: "Notes", kind: "text" as const };
  const read = (offset: number, limit: number) =>
    fileParts.part(info, text(content), { name: "Notes", offset, limit });

  return Promise.all([read(0, 3), read(2, 3), read(3, 10)]).then((parts) => {
    expect(parts).toMatchObject([
      { text: "ab" },
      { text: "😀c" },
      { text: "cd" },
    ]);
    expect(parts[0].note).toContain("offset 2");
    expect(parts[2].note).toContain("the end");
  });
});

it("gives the pages that were asked for, up to the last page, and at most 20 in one read", async () => {
  const info = { name: "plan.pdf", kind: "pdf" as const };
  const data = await pdf(30);
  const read = (pages?: string) =>
    fileParts.part(info, data, { name: "plan.pdf", pages });

  const tail = await read("25-40");
  if (!("file" in tail)) throw new Error("No pages.");
  expect((await PDFDocument.load(tail.file.data)).getPageCount()).toBe(6);
  await expect(read("1-21")).rejects.toThrow(ToolDenied);
  await expect(read()).rejects.toThrow(ToolDenied);
  await expect(read("31")).rejects.toThrow(ToolDenied);
  expect(
    await fileParts.part(info, await pdf(3), { name: "plan.pdf" }),
  ).toMatchObject({ whole: true });
});

it("does not open a PDF that needs a password", async () => {
  const document = await PDFDocument.create();
  document.addPage([200, 200]);
  document.encrypt({ userPassword: "secret", ownerPassword: "owner" });

  expect(
    await fileParts.open({ kind: "pdf", data: await document.save() }),
  ).toBeNull();
});
