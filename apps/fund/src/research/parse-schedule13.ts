import { asRecord } from "./as-record.ts";
import { parseXml } from "./parse-xml.ts";
import { xmlText } from "./xml-text.ts";

export interface Schedule13 {
  /** 10 digits as filed; null when the filing gives none. */
  issuerCik: string | null;
  issuerName: string | null;
  /** The title of the class of securities, such as `Common Stock`. */
  classTitle: string | null;
  /** In capitals, in the filing's order. */
  cusips: string[];
}

function localName(name: string): string {
  return name.replace(/^.*:/, "").toLowerCase();
}

/** The texts of the elements named `names` anywhere under `node`, in document order. A name matches without its namespace prefix and in any case. */
function texts(node: unknown, names: ReadonlySet<string>): string[] {
  const found: string[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const record = asRecord(value);
    if (!record) return;
    for (const [name, child] of Object.entries(record)) {
      if (names.has(localName(name))) {
        for (const item of Array.isArray(child) ? child : [child]) {
          const text = xmlText(item)?.trim();
          if (text) found.push(text);
        }
      } else visit(child);
    }
  };
  visit(node);
  return found;
}

/**
 * Reads the issuer and its CUSIPs from the XML of a Schedule 13G or 13D, or
 * of an amendment to one. The elements may have a namespace prefix or not.
 * Throws when the text is not such a submission.
 */
export function parseSchedule13(body: string): Schedule13 {
  const root = Object.entries(parseXml(body)).find(
    ([name]) => localName(name) === "edgarsubmission",
  )?.[1];
  if (!asRecord(root)) {
    throw new Error("The answer is not a Schedule 13G or 13D submission.");
  }
  const first = (...names: string[]) => texts(root, new Set(names))[0] ?? null;
  return {
    issuerCik: first("issuercik"),
    issuerName: first("issuername"),
    classTitle: first("securitiesclasstitle", "titleofclass"),
    cusips: [
      ...new Set(
        texts(root, new Set(["issuercusipnumber", "issuercusip"])).map(
          (cusip) => cusip.toUpperCase(),
        ),
      ),
    ],
  };
}
