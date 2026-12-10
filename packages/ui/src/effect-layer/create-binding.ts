import type { d } from "typegpu";
import type { EffectBuffer } from "./types.ts";

// A storage entry for a runtime-sized array holds a function that takes a
// length and returns the array schema. Every schema is also a function, which
// makes a value, but none of them returns a schema, so `Sized` leaves a plain
// schema as it is.
type Sized<Schema> = Schema extends ((
  count: number,
) => infer Array extends d.AnyWgslData)
  ? Array
  : Schema;

type ResourceFor<Entry> = Entry extends {
  readonly uniform: infer Schema extends d.AnyWgslData;
}
  ? EffectBuffer<Schema, "uniform">
  : Entry extends { readonly storage: infer Schema }
    ? Sized<Schema> extends infer Array extends d.AnyWgslData
      ? EffectBuffer<Array, "storage">
      : never
    : Entry extends { readonly texture: unknown }
      ? GPUTextureView
      : Entry extends { readonly sampler: unknown }
        ? GPUSampler
        : never;

/**
 * The resource that each entry of a TypeGPU bind group layout with `Entries`
 * takes: a buffer, a texture view or a sampler.
 *
 * @internal
 */
export type BindGroupInput<Entries> = {
  readonly [Key in keyof Entries]: ResourceFor<Entries[Key]>;
};

/**
 * A bind group layout of a `*-layout.ts` module, as
 * `codegen/generate-wgsl.ts` resolves it: its group `index`, its layout
 * `entries`, and `bind`, which turns the resources into bind group entries.
 * `Entries` are the entries of the TypeGPU layout, which give the schema of
 * each resource.
 *
 * @internal
 */
export interface EffectLayout<Entries> {
  readonly label: string;
  readonly index: number;
  readonly entries: readonly GPUBindGroupLayoutEntry[];
  readonly bind: (resources: BindGroupInput<Entries>) => GPUBindGroupEntry[];
}

/**
 * The parts of an `EffectLayout` that `bindGroupLayoutOf` needs to make a GPU
 * bind group layout, whatever its entries.
 *
 * @internal
 */
export type AnyEffectLayout = Pick<
  EffectLayout<unknown>,
  "label" | "index" | "entries"
>;

/**
 * A bind group with the group index that its layout declares.
 *
 * @internal
 */
export interface EffectBindGroup {
  readonly index: number;
  readonly bindGroup: GPUBindGroup;
}

const deviceLayouts = new WeakMap<
  GPUDevice,
  Map<AnyEffectLayout, GPUBindGroupLayout>
>();

/**
 * The bind group layout of `layout` on `device`, which it makes once per
 * device.
 *
 * @internal
 */
export function bindGroupLayoutOf(device: GPUDevice, layout: AnyEffectLayout) {
  let layouts = deviceLayouts.get(device);
  if (layouts === undefined) {
    layouts = new Map();
    deviceLayouts.set(device, layouts);
  }
  let made = layouts.get(layout);
  if (made === undefined) {
    made = device.createBindGroupLayout({
      label: layout.label,
      entries: [...layout.entries],
    });
    layouts.set(layout, made);
  }
  return made;
}

/**
 * A bind group of `layout` that holds `resources`.
 *
 * @internal
 */
export function createBindGroup<Entries>(
  device: GPUDevice,
  layout: EffectLayout<Entries>,
  resources: BindGroupInput<Entries>,
): EffectBindGroup {
  return {
    index: layout.index,
    bindGroup: device.createBindGroup({
      label: layout.label,
      layout: bindGroupLayoutOf(device, layout),
      entries: layout.bind(resources),
    }),
  };
}

/**
 * Returns a getter for the bind group of the resources that `resources`
 * returns. The getter makes the bind group again when any resource is a
 * different object than before, such as a packed buffer that grew.
 *
 * @internal
 */
export function createBinding<Entries>(
  device: GPUDevice,
  layout: EffectLayout<Entries>,
  resources: () => BindGroupInput<Entries>,
) {
  let bound: Record<string, unknown> = {};
  let bindGroup: EffectBindGroup | null = null;
  return () => {
    const current = resources();
    if (
      bindGroup === null ||
      Object.entries(current).some(([key, resource]) => resource !== bound[key])
    ) {
      bound = current;
      bindGroup = createBindGroup(device, layout, current);
    }
    return bindGroup;
  };
}
