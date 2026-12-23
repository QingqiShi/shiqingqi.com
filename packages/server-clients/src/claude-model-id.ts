const LOCAL_MODEL_ID = "claude-haiku-5-5";

/**
 * The Claude model to call: `deployedId` on a Vercel deployment, and Haiku
 * everywhere else, so that a local run never spends money on a more
 * expensive model. `USE_DEPLOYED_MODELS=1` turns the replacement off for one
 * local run. Only the user decides on that.
 */
export function claudeModelId(deployedId: string): string {
  const { VERCEL_ENV, USE_DEPLOYED_MODELS } = process.env;
  const isDeployed = VERCEL_ENV === "production" || VERCEL_ENV === "preview";
  return isDeployed || USE_DEPLOYED_MODELS === "1"
    ? deployedId
    : LOCAL_MODEL_ID;
}
