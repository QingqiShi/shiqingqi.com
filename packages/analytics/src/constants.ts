// Next inlines both values at build time, and only when they are read as whole
// `process.env.X` expressions. When they are undefined, `initPostHog` never
// runs and every helper beside it does nothing.
export const POSTHOG_TOKEN = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
export const POSTHOG_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST;
