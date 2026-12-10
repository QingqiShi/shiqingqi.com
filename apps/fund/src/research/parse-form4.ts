import { asRecord } from "./as-record.ts";
import { parseXml } from "./parse-xml.ts";
import { xmlText } from "./xml-text.ts";

export interface ReportingOwner {
  name: string | null;
  isDirector: boolean;
  isOfficer: boolean;
  officerTitle: string | null;
  isTenPercentOwner: boolean;
}

export interface InsiderTransaction {
  derivative: boolean;
  securityTitle: string | null;
  date: string | null;
  code: string | null;
  shares: number | null;
  pricePerShare: number | null;
  /** `acquired` or `disposed`, else the code as given. */
  acquiredOrDisposed: string | null;
  sharesOwnedAfter: number | null;
  /** `direct` or `indirect`, else the code as given. */
  ownership: string | null;
  /** How an indirect holding is held, such as `By Trust`. */
  natureOfOwnership: string | null;
  /** The ids of the filing's footnotes that this row cites. */
  footnotes: string[];
}

export interface Form4 {
  issuer: {
    cik: string | null;
    name: string | null;
    tradingSymbol: string | null;
  };
  periodOfReport: string | null;
  /** The box that says the trades follow a Rule 10b5-1 plan; null on a form that has no such box. */
  rule10b5One: boolean | null;
  reportingOwners: ReportingOwner[];
  /** The rows with a transaction; a holding with no transaction is left out. */
  transactions: InsiderTransaction[];
  /** By id, such as `F1`. */
  footnotes: Record<string, string>;
}

function list(value: unknown): Record<string, unknown>[] {
  const values = Array.isArray(value) ? value : [value];
  return values.flatMap((item) => {
    const record = asRecord(item);
    return record ? [record] : [];
  });
}

function at(node: unknown, ...path: string[]): unknown {
  let current = node;
  for (const name of path) current = asRecord(current)?.[name];
  return current;
}

/** The text of an element, or of its `value` child, because the form wraps most fields in one. */
function text(node: unknown): string | null {
  const own = xmlText(node);
  const value = own ?? xmlText(asRecord(node)?.value);
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? null : trimmed;
}

function number(node: unknown): number | null {
  const value = text(node);
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function flag(node: unknown): boolean | null {
  const value = text(node)?.toLowerCase();
  if (value === "1" || value === "true") return true;
  if (value === "0" || value === "false") return false;
  return null;
}

function footnoteIds(node: unknown): string[] {
  const ids: string[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const record = asRecord(value);
    if (!record) return;
    for (const [name, child] of Object.entries(record)) {
      if (name === "footnoteId") {
        for (const note of list(child)) {
          const id = note["@_id"];
          if (typeof id === "string" && !ids.includes(id)) ids.push(id);
        }
      } else visit(child);
    }
  };
  visit(node);
  return ids;
}

const ACQUIRED_OR_DISPOSED: Record<string, string> = {
  A: "acquired",
  D: "disposed",
};
const OWNERSHIP: Record<string, string> = { D: "direct", I: "indirect" };

function transaction(
  row: Record<string, unknown>,
  derivative: boolean,
): InsiderTransaction {
  const acquiredOrDisposed = text(
    at(row, "transactionAmounts", "transactionAcquiredDisposedCode"),
  );
  const ownership = text(
    at(row, "ownershipNature", "directOrIndirectOwnership"),
  );
  return {
    derivative,
    securityTitle: text(row.securityTitle),
    date: text(row.transactionDate),
    code: text(at(row, "transactionCoding", "transactionCode")),
    shares: number(at(row, "transactionAmounts", "transactionShares")),
    pricePerShare: number(
      at(row, "transactionAmounts", "transactionPricePerShare"),
    ),
    acquiredOrDisposed:
      acquiredOrDisposed === null
        ? null
        : (ACQUIRED_OR_DISPOSED[acquiredOrDisposed] ?? acquiredOrDisposed),
    sharesOwnedAfter: number(
      at(row, "postTransactionAmounts", "sharesOwnedFollowingTransaction"),
    ),
    ownership: ownership === null ? null : (OWNERSHIP[ownership] ?? ownership),
    natureOfOwnership: text(at(row, "ownershipNature", "natureOfOwnership")),
    footnotes: footnoteIds(row),
  };
}

/**
 * Reads the owners and transactions of a Form 4 or 4/A ownership document.
 * The transactions of the non-derivative table come first, and each table
 * keeps the form's order. Throws when the text is not such a document.
 */
export function parseForm4(body: string): Form4 {
  const document = asRecord(parseXml(body).ownershipDocument);
  if (!document) throw new Error("The answer is not an ownership document.");
  const issuer = document.issuer;
  return {
    issuer: {
      cik: text(at(issuer, "issuerCik")),
      name: text(at(issuer, "issuerName")),
      tradingSymbol: text(at(issuer, "issuerTradingSymbol")),
    },
    periodOfReport: text(document.periodOfReport),
    rule10b5One: flag(document.aff10b5One),
    reportingOwners: list(document.reportingOwner).map((owner) => {
      const relationship = owner.reportingOwnerRelationship;
      return {
        name: text(at(owner, "reportingOwnerId", "rptOwnerName")),
        isDirector: flag(at(relationship, "isDirector")) ?? false,
        isOfficer: flag(at(relationship, "isOfficer")) ?? false,
        officerTitle: text(at(relationship, "officerTitle")),
        isTenPercentOwner: flag(at(relationship, "isTenPercentOwner")) ?? false,
      };
    }),
    transactions: [
      ...list(
        at(document, "nonDerivativeTable", "nonDerivativeTransaction"),
      ).map((row) => transaction(row, false)),
      ...list(at(document, "derivativeTable", "derivativeTransaction")).map(
        (row) => transaction(row, true),
      ),
    ],
    footnotes: Object.fromEntries(
      list(at(document, "footnotes", "footnote")).flatMap((note) => {
        const id = note["@_id"];
        const content = xmlText(note);
        return typeof id === "string" && content !== null
          ? [[id, content.trim()]]
          : [];
      }),
    ),
  };
}
