import {
  AnalyticsExtensions,
  ErrorTrackingExtensions,
  ToolbarExtensions,
} from "posthog-js/dist/extension-bundles";
import posthog from "posthog-js/dist/module.slim";

/**
 * PostHog with only the parts that the apps use. The full `posthog-js` also
 * holds session replay, surveys, feature flags, experiments, logs and
 * conversations. To use one of those, add its bundle here: a switch in the
 * PostHog dashboard has no effect without it.
 */
export const slimPosthog = {
  posthog,
  extensionClasses: {
    ...AnalyticsExtensions,
    ...ErrorTrackingExtensions,
    ...ToolbarExtensions,
  },
};
