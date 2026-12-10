import { storedIds } from "../accounts/stored-ids.ts";

const STORAGE_KEY = "finance:recurring-rule-declines";
const LEGACY_STORAGE_KEY = "finance:rule-declines";

function declinedIds() {
  return new Set([
    ...storedIds.read(STORAGE_KEY),
    ...storedIds.read(LEGACY_STORAGE_KEY),
  ]);
}

/**
 * The Payees whose "Make it a recurring rule?" offer was declined on this device. It
 * is a convenience: when storage is blocked, the offer shows again.
 */
export const recurringRuleDeclines = {
  has(payeeId: string) {
    return declinedIds().has(payeeId);
  },
  add(payeeId: string) {
    const declined = declinedIds();
    declined.add(payeeId);
    storedIds.write(STORAGE_KEY, declined);
  },
};
