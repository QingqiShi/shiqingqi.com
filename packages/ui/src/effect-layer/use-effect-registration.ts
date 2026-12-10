import { use, useLayoutEffect, useRef, useState } from "react";
import type { EffectRegistration } from "./create-effect-registry.ts";
import { EffectAttachmentContext } from "./effect-attachment-context.ts";
import { EffectLayerContext } from "./effect-layer-context.ts";
import { EffectScopeContext } from "./effect-scope-context.ts";
import type { EffectSettings } from "./types.ts";

/**
 * The registration under every effect hook. It returns a ref callback that
 * registers each element it is attached to with `roles` and `settings`. The
 * scope is that of the nearest `EffectContainer` above the hook, and the
 * Effect attachment is that of the nearest `EffectAttachment` above the
 * hook. The ref stays the same when the roles, the settings, the scope or
 * the attachment change. The registration takes the new values instead, so
 * the element keeps its id. With `holds`, each element is an Effect
 * container that holds that scope. With `occludes`, each element is an
 * occluder, and with `modal` a modal one. Outside an `EffectLayerProvider`
 * the ref does nothing.
 *
 * @internal
 */
export function useEffectRegistration(
  roles: number,
  settings: EffectSettings,
  holds: number | null = null,
  occludes = false,
  modal = false,
) {
  const registry = use(EffectLayerContext);
  const scope = use(EffectScopeContext);
  const attachment = use(EffectAttachmentContext);
  const [registrations] = useState(() => new Set<EffectRegistration>());
  const currentRef = useRef({ roles, settings, scope, attachment });

  useLayoutEffect(() => {
    currentRef.current = { roles, settings, scope, attachment };
    for (const registration of registrations) {
      registration.update(roles, settings, scope, attachment);
    }
  }, [registrations, roles, settings, scope, attachment]);

  return (element: Element | null): (() => void) | undefined => {
    if (element === null || registry === null) {
      return undefined;
    }
    const current = currentRef.current;
    const registration = registry.register(
      element,
      current.roles,
      current.settings,
      {
        scope: current.scope,
        holds,
        occludes,
        modal,
        attachment: current.attachment,
      },
    );
    registrations.add(registration);
    return () => {
      registrations.delete(registration);
      registration.remove();
    };
  };
}
