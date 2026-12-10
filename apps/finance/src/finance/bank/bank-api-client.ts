import { fetchJson } from "@tuja/auth-ui/fetch-json";
import type {
  InstructionChange,
  QuickAddRequest,
  QuickAddResponse,
  SuggestRequest,
  SuggestResponse,
  InstructionChangeRequest,
} from "../ai/types.ts";
import type {
  BankLinkView,
  CredentialView,
  ProviderAccountsResponse,
  PutBankLinkRequest,
  SyncNowResponse,
  UnmatchedEntriesResponse,
} from "./types.ts";

async function sendJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetchJson(path, init);
  return (await response.json()) as T;
}

/** Fetch wrappers for the Bank data settings, Review, quick add, the editor's Suggest button and "Update AI instructions". */
export const bankApiClient = {
  /** The provider accounts with their link state, or `not_connected`. */
  listProviderAccounts() {
    return sendJson<ProviderAccountsResponse>("/api/bank/accounts");
  },

  /** Stores the owner's Lunch Flow API key; throws `ApiError` `auth` when Lunch Flow refuses it. */
  putCredential(apiKey: string) {
    return sendJson<CredentialView>("/api/bank/credential", {
      method: "PUT",
      body: JSON.stringify({ apiKey }),
    });
  },

  /** Forgets the API key; the Bank links stay. */
  async removeCredential() {
    await fetchJson("/api/bank/credential", { method: "DELETE" });
  },

  /** Binds a cash or credit account to a provider account; binding again updates the link. */
  putLink(request: PutBankLinkRequest) {
    return sendJson<BankLinkView>("/api/bank/links", {
      method: "PUT",
      body: JSON.stringify(request),
    });
  },

  async removeLink(linkId: string) {
    await fetchJson(`/api/bank/links?linkId=${encodeURIComponent(linkId)}`, {
      method: "DELETE",
    });
  },

  /** Syncs every link now. Pull afterwards: the result's `clock` is the Household clock after the sync. */
  syncNow() {
    return sendJson<SyncNowResponse>("/api/bank/sync-now", {
      method: "POST",
      body: "{}",
    });
  },

  /** The Entries behind a link's balance difference, which no bank transaction backs. */
  listUnmatchedEntries(linkId: string, signal?: AbortSignal) {
    return sendJson<UnmatchedEntriesResponse>(
      `/api/bank/unmatched-entries?linkId=${encodeURIComponent(linkId)}`,
      { signal },
    );
  },

  /** Keeps a Transaction that no bank transaction of the link backs, so the balance check stops listing it. */
  async keepTransaction(linkId: string, transactionId: string) {
    await fetchJson("/api/bank/kept-transactions", {
      method: "PUT",
      body: JSON.stringify({ linkId, transactionId }),
    });
  },

  /** Undoes `keepTransaction`. */
  async unkeepTransaction(linkId: string, transactionId: string) {
    const query = new URLSearchParams({ linkId, transactionId });
    await fetchJson(`/api/bank/kept-transactions?${query.toString()}`, {
      method: "DELETE",
    });
  },

  /** The AI's labels for one Transaction, from the labeller that labels bank transactions. */
  suggest(input: SuggestRequest) {
    return sendJson<SuggestResponse>("/api/ai/suggest", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  /** What the AI reads in a quick-add line. Nothing is saved. */
  quickAdd(input: QuickAddRequest, signal?: AbortSignal) {
    return sendJson<QuickAddResponse>("/api/ai/quick-add", {
      method: "POST",
      body: JSON.stringify(input),
      signal,
    });
  },

  /** A draft change to the AI instructions after a Member corrected the AI's labels. Nothing is saved. */
  draftInstructionChange(input: InstructionChangeRequest) {
    return sendJson<InstructionChange>("/api/ai/instruction-change", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
};
