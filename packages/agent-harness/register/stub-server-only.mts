import { registerHooks } from "node:module";

const STUB = import.meta.resolve("./empty-module.mts");

// Only the compiler of Next.js knows `server-only`.
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "server-only"
      ? { url: STUB, shortCircuit: true }
      : next(specifier, context),
});
