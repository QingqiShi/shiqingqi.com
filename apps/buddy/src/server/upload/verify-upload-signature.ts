import {
  createHash,
  createPublicKey,
  sign,
  verify,
  type KeyObject,
} from "node:crypto";

const MAC_PATTERN = /^[a-z0-9-]{3,32}$/;

// The DER header of an Ed25519 SubjectPublicKeyInfo, before the 32 key bytes.
const SPKI_ED25519_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

const UPLOAD_HEADERS = {
  mac: "Buddy-Mac",
  signature: "Buddy-Signature",
} as const;

/** The Mac app that predates `Buddy-Mac` sends this header, so the server reads both. */
const LEGACY_MAC_HEADER = "Buddy-Machine";

/** A signed read carries the upload headers and the time it was signed at. */
export const READ_HEADERS = { ...UPLOAD_HEADERS, at: "Buddy-At" } as const;

/**
 * The bytes that the Mac signs. They bind the publicId, the Mac and the
 * body. The body's `at` makes each upload different, so the server refuses a
 * replay: an upload whose `at` is not later than the Mac's last one.
 */
function uploadMessage(fields: {
  publicId: string;
  mac: string;
  body: Uint8Array;
}) {
  const bodyHash = createHash("sha256").update(fields.body).digest("hex");
  return Buffer.from(
    ["buddy-upload-v2", fields.publicId, fields.mac, bodyHash].join("\n"),
  );
}

/**
 * The bytes that the Mac signs for a read of its account. `at` limits the
 * signature to the server's clock-skew window.
 */
export function readMessage(fields: {
  publicId: string;
  mac: string;
  at: number;
}) {
  return Buffer.from(
    ["buddy-read-v1", fields.publicId, fields.mac, String(fields.at)].join(
      "\n",
    ),
  );
}

export function publicKeyFromRaw(base64: string): KeyObject {
  const raw = Buffer.from(base64, "base64");
  if (raw.length !== 32) throw new Error("An Ed25519 public key has 32 bytes.");
  return createPublicKey({
    key: Buffer.concat([SPKI_ED25519_PREFIX, raw]),
    format: "der",
    type: "spki",
  });
}

export function rawPublicKey(key: KeyObject): string {
  const spki = key.export({ format: "der", type: "spki" });
  return spki.subarray(SPKI_ED25519_PREFIX.length).toString("base64");
}

/** The Mac and signature of the headers, or null when they cannot be a signed upload. */
export function readUploadHeaders(headers: Headers) {
  const mac =
    headers.get(UPLOAD_HEADERS.mac) ?? headers.get(LEGACY_MAC_HEADER) ?? "";
  const signature = Buffer.from(
    headers.get(UPLOAD_HEADERS.signature) ?? "",
    "base64",
  );
  if (!MAC_PATTERN.test(mac) || signature.length !== 64) return null;
  return { mac, signature };
}

/** The Mac, signature and time of a signed read's headers, or null when they cannot be one. */
export function readReadHeaders(headers: Headers) {
  const signed = readUploadHeaders(headers);
  const at = headers.get(READ_HEADERS.at) ?? "";
  if (!signed || !/^\d{1,15}$/.test(at)) return null;
  return { ...signed, at: Number(at) };
}

function verifyMessage(
  message: Buffer,
  signature: Uint8Array,
  publicKey: string,
) {
  try {
    return verify(null, message, publicKeyFromRaw(publicKey), signature);
  } catch {
    return false;
  }
}

/** True when the private half of `publicKey` signed this body for `publicId` from `mac`. */
export function verifyUploadSignature({
  publicId,
  mac,
  signature,
  body,
  publicKey,
}: {
  publicId: string;
  mac: string;
  signature: Uint8Array;
  body: Uint8Array;
  publicKey: string;
}): boolean {
  return verifyMessage(
    uploadMessage({ publicId, mac, body }),
    signature,
    publicKey,
  );
}

/** True when the private half of `publicKey` signed a read of `publicId` from `mac` at `at`. */
export function verifyReadSignature({
  publicId,
  mac,
  at,
  signature,
  publicKey,
}: {
  publicId: string;
  mac: string;
  at: number;
  signature: Uint8Array;
  publicKey: string;
}): boolean {
  return verifyMessage(
    readMessage({ publicId, mac, at }),
    signature,
    publicKey,
  );
}

/** The headers of a signed upload. The Mac app signs the same way. */
export function signUpload({
  publicId,
  mac,
  privateKey,
  body,
}: {
  publicId: string;
  mac: string;
  privateKey: KeyObject;
  body: Uint8Array;
}): Record<string, string> {
  return {
    [UPLOAD_HEADERS.mac]: mac,
    [UPLOAD_HEADERS.signature]: sign(
      null,
      uploadMessage({ publicId, mac, body }),
      privateKey,
    ).toString("base64"),
  };
}
