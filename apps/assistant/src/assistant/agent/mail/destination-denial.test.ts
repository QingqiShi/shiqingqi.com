import { describe, expect, it } from "vitest";
import type { MailFolder } from "#src/assistant/mail/imap/types.ts";
import {
  destinationDenial,
  findFolderNamed,
  newFolderName,
} from "./destination-denial.ts";

function folder(
  path: string,
  options: { specialUse?: string; selectable?: boolean } = {},
): MailFolder {
  return {
    path,
    name: path.split("/").at(-1) ?? path,
    delimiter: "/",
    specialUse: options.specialUse ?? null,
    selectable: options.selectable ?? true,
  };
}

describe("destinationDenial", () => {
  it("lets mail go into the user's folders, the inbox, the archive and Junk, and denies Trash, Sent, Drafts, the virtual folders and folders that only hold folders", () => {
    const open = [
      folder("INBOX"),
      folder("Archive", { specialUse: "\\Archive" }),
      folder("[Gmail]/Spam", { specialUse: "\\Junk" }),
      folder("Finance"),
      folder("Work/Projects"),
    ];
    const closed = [
      folder("[Gmail]", { selectable: false }),
      folder("[Gmail]/All Mail", { specialUse: "\\All" }),
      folder("[Gmail]/Sent Mail", { specialUse: "\\Sent" }),
      folder("[Gmail]/Drafts", { specialUse: "\\Drafts" }),
      folder("[Gmail]/Bin", { specialUse: "\\Trash" }),
      folder("[Gmail]/Starred", { specialUse: "\\Flagged" }),
      folder("[Gmail]/Important", { specialUse: "\\Important" }),
    ];

    expect(open.map(destinationDenial)).toEqual(open.map(() => null));
    for (const denied of closed) {
      expect(destinationDenial(denied)).not.toBeNull();
    }
  });
});

describe("newFolderName", () => {
  it("strips control characters, the delimiter and wildcards, and collapses spaces", () => {
    expect(newFolderName("  Travel\u0000/\tBookings*% ", "/")).toBe(
      "Travel Bookings",
    );
    expect(newFolderName("Bills.Home", ".")).toBe("Bills Home");
  });

  it("cuts a long name to 40 characters and denies an empty one", () => {
    expect(newFolderName("a".repeat(60), "/")).toHaveLength(40);
    expect(newFolderName(" / \u0007 ", "/")).toBeNull();
  });
});

describe("findFolderNamed", () => {
  it("finds an existing folder by its path or name, ignoring case and spaces", () => {
    const folders = [folder("INBOX"), folder("My Bills"), folder("Work/Trips")];

    expect(findFolderNamed("my bills", folders)?.path).toBe("My Bills");
    expect(findFolderNamed("MyBills", folders)?.path).toBe("My Bills");
    expect(findFolderNamed("trips", folders)?.path).toBe("Work/Trips");
    expect(findFolderNamed("Inbox", folders)?.path).toBe("INBOX");
    expect(findFolderNamed("Receipts", folders)).toBeNull();
  });
});
