import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import { readMailFolder } from "@tuja/server-email/make-file-email-sender";
import { mailDirOf } from "./mail-dir.ts";

const port = execFileSync(
  "node",
  ["../../scripts/get-worktree-port.mjs", "100"],
  { encoding: "utf8" },
).trim();

/** A CDP virtual authenticator on `page`, so that passkey ceremonies complete without a person. */
async function addVirtualAuthenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

/**
 * Saves a passkey on the sign-up page, and waits until the page has left it. A
 * click before the page has hydrated does nothing, so the click repeats.
 */
async function savePasskey(page: Page) {
  const isSignUp = (url: URL) => url.pathname.includes("/sign-up/");
  await page.waitForURL(isSignUp);
  await expect(async () => {
    if (isSignUp(new URL(page.url()))) {
      await page
        .getByRole("button", { name: "Save a passkey" })
        .click({ timeout: 2000 });
    }
    await page.waitForURL((url) => !isSignUp(url), { timeout: 5000 });
  }).toPass({ timeout: 20_000 });
}

async function signUpCode(email: string): Promise<string> {
  let code: string | undefined;
  await expect
    .poll(async () => {
      const sent = (await readMailFolder(mailDirOf(port))).findLast(
        ({ to }) => to === email,
      );
      code = /^(\d{6}) is your Trips sign-up code$/.exec(
        sent?.subject ?? "",
      )?.[1];
      return code;
    })
    .toBeDefined();
  if (!code) throw new Error(`No sign-up code for ${email}`);
  return code;
}

/**
 * Signs up a new user on the sign-in page that `page` shows, with the emailed
 * code and a passkey, and returns the email. The server under test makes each
 * new user an owner of the sample trip, but not a `guest`.
 */
export async function signUp(
  page: Page,
  name: "mara" | "guest" = "mara",
): Promise<string> {
  await addVirtualAuthenticator(page);
  const email = `${name}-${crypto.randomUUID()}@example.com`;
  await page.getByRole("textbox", { name: /^Email/ }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-up code" }).click();
  await page
    .getByRole("textbox", { name: "Code" })
    .fill(await signUpCode(email));
  await page.getByRole("button", { name: "Continue" }).click();
  await savePasskey(page);
  return email;
}
