import { builtinEnvironments, type Environment } from "vitest/runtime";

const jsdom = builtinEnvironments.jsdom;

/**
 * The jsdom environment, without the empty web-storage globals of Node 26.
 * Vitest skips a jsdom key that the global scope already holds, so those
 * globals hide `localStorage` and `sessionStorage`. Delete them first.
 */
const jsdomWebStorage: Environment = {
  ...jsdom,
  name: "jsdom-web-storage",
  setup(global, options) {
    Reflect.deleteProperty(globalThis, "localStorage");
    Reflect.deleteProperty(globalThis, "sessionStorage");
    return jsdom.setup(global, options);
  },
  // The `vmThreads` pool calls this instead. The scope is new, so it has
  // jsdom's web storage, but it does not have the web streams of Node, which
  // jsdom does not implement.
  async setupVM(options) {
    if (!jsdom.setupVM) throw new Error("Vitest's jsdom cannot run in a VM.");
    const vm = await jsdom.setupVM(options);
    Object.assign(vm.getVmContext(), {
      ReadableStream,
      WritableStream,
      TransformStream,
      TextDecoderStream,
      TextEncoderStream,
    });
    return vm;
  },
};

export default jsdomWebStorage;
