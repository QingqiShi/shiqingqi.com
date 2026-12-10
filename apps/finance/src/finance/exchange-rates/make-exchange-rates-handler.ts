import { householdRepository } from "../db/repositories/household-repository.ts";
import type { RepositoryScope } from "../db/repositories/types.ts";
import type { FinanceDb } from "../db/types.ts";
import { withHousehold } from "../db/with-household.ts";
import { financeJson } from "../http/finance-json.ts";
import {
  guardFinanceRequest,
  type FinanceRequestGuardDependencies,
} from "../http/guard-finance-request.ts";
import { refuseOtherSchemaVersion } from "../sync/refuse-other-schema-version.ts";
import { REPLICA_SCHEMA_VERSION } from "../sync/replica-schema-version.ts";
import { withSchemaVersion } from "../sync/with-schema-version.ts";
import {
  exchangeRateCursor,
  type ExchangeRateCursor,
} from "./exchange-rate-cursor.ts";
import { exchangeRateRepository } from "./exchange-rate-repository.ts";
import type { ExchangeRatesResponse } from "./exchange-rate-row-schema.ts";
import {
  findHouseholdPairs,
  householdPairsId,
} from "./find-household-pairs.ts";

interface ExchangeRatesHandlerDependencies extends FinanceRequestGuardDependencies {
  getDb: () => FinanceDb;
  schemaVersion?: number;
}

async function readRates(
  scope: RepositoryScope,
  since: ExchangeRateCursor | null,
): Promise<ExchangeRatesResponse> {
  const household = await householdRepository.find(scope);
  const pairs = household
    ? await findHouseholdPairs(scope, household.baseCurrency)
    : [];
  const pairsId = householdPairsId(pairs);
  const seq = await exchangeRateRepository.lastSeq(scope.db);
  const replace =
    since === null || since.pairsId !== pairsId || since.seq > seq;
  const rates = await exchangeRateRepository.listForPairs(
    scope.db,
    pairs,
    replace ? 0 : since.seq,
  );
  return {
    cursor: exchangeRateCursor.format({ seq, pairsId }),
    replace,
    rates,
  };
}

/** Follows the schema version handshake of `/api/sync`. */
export function makeExchangeRatesHandler(
  dependencies: ExchangeRatesHandlerDependencies,
) {
  const schemaVersion = dependencies.schemaVersion ?? REPLICA_SCHEMA_VERSION;
  return withSchemaVersion(schemaVersion, async (request) => {
    const session = await guardFinanceRequest(dependencies, request, {
      write: false,
    });
    if (session instanceof Response) return session;
    const refused = refuseOtherSchemaVersion(request, schemaVersion);
    if (refused) return refused;
    const since = exchangeRateCursor.parse(
      new URL(request.url).searchParams.get("since"),
    );
    return financeJson(
      await withHousehold(dependencies.getDb(), session.householdId, (scope) =>
        readRates(scope, since),
      ),
    );
  });
}
