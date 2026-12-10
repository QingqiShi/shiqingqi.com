/** The server refused the login: the password or token is wrong, revoked, or IMAP is off. */
export class MailAccountAuthError extends Error {
  readonly serverResponseCode: string | undefined;

  constructor(
    message = "The mail server refused the login",
    serverResponseCode?: string,
  ) {
    super(message);
    this.name = "MailAccountAuthError";
    this.serverResponseCode = serverResponseCode;
  }
}

/**
 * The server refused a login with an OAuth access token that the provider
 * had just issued. The grant still works, so reconnecting the account does not
 * help: Outlook refuses such logins for a while with "User is authenticated
 * but not connected", and a later run logs in.
 */
export class ImapSessionRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImapSessionRefusedError";
  }
}
