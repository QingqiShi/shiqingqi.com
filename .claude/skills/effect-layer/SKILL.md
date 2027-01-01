---
name: effect-layer
description: How elements join the @tuja/ui WebGPU effect layer. Consult before you add or move an effect hook (useRipple, useLiquid, useRingLight, useDust, useLightBeam, useCaustic, useBlackHole, useDustAttractor, useEffectElement, useEffectContainer, useEffectOccluder, useEffectSticky, useScrollRegion), before you make a fixed, sticky or scrolling surface that can hold controls with effects (Switch, SegmentedControl, TabView, Toast), before an effect draws or bends the content of an element (data-effect-content, contentAt), and before you add a <canvas> element anywhere in packages/ui.
---

# Effect layer

The layer is global: `EffectLayerProvider` mounts it once. Each `<canvas>`
element belongs to an **Effect attachment**, which is either the viewport or a
**Scroll region**. The page is the root Scroll region. A `<canvas>` element
never belongs to an element, and a component never adds one.

## Join

- An element joins only through the ref of an effect hook.
- `useEffectContainer` and `<EffectContainer>` clip effects to a box and keep
  them apart from each other.
- `useEffectOccluder` hides the effects under a surface that shows over the page.
  A surface on the viewport, such as a menu or a toast, hides only the effects
  that are also on the viewport, and dust. Its `z-index` must put it over
  `layer.effect`, because the other effects that scroll with the page stay on
  under it.
  For a surface that locks the page, such as a sheet or a modal dialog, use
  `useEffectOccluder({ modal: true })`. While that surface shows, the layer
  frees the `<canvas>` elements of the page and of each Scroll region under it.

## Declare the attachment

The attachment is the nearest `EffectAttachment` above the effect hook in the
React tree, also through a portal. Measuring only gives the geometry. It does
not choose the `<canvas>` element.

| The box…                                                       | Declare                                                                                                                                                                                                |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| scrolls with the page                                          | nothing (default)                                                                                                                                                                                      |
| is fixed to the viewport                                       | `<EffectAttachment value="viewport">`                                                                                                                                                                  |
| is fixed by its bottom inset only                              | `<EffectAttachment value="viewport-bottom">`                                                                                                                                                           |
| is `position: sticky` against the page                         | `const sticky = useEffectSticky()`: put its `ref` and `css` on the sticky box, and `<EffectAttachment value={sticky}>` inside it                                                                       |
| is a scroller with effects inside                              | `useScrollRegion()`: put the `scroller` ref on the scroller and the `content` ref on one `position: relative` box that holds all the scrolled content, with `<EffectAttachment value={region}>` inside |
| is `position: sticky` in a Scroll region                       | `useEffectSticky()` as against the page, inside `<EffectAttachment value={region}>`                                                                                                                    |
| is fixed at one breakpoint and sticky at another               | `useEffectSticky()`: a fixed box at its inset counts as stuck                                                                                                                                          |
| holds fixed or sticky boxes (a preview box with a `transform`) | `<EffectAttachment value="containing-block">`                                                                                                                                                          |

- While a sticky box is not stuck, it sits on the plane right under the scroll
  `<canvas>` elements, so the effects of its controls show. While it is stuck,
  it is on its own plane (`raised` for sticky chrome). The plane comes only from the `css` of `useEffectSticky`, placed
  after the box's own styles, so the plane and the attachment follow the same
  stuck watch. Do not switch the plane of a sticky box yourself.
- Destructure the result (`const { ref, isStuck, css } = sticky`) and pass the
  whole result to `EffectAttachment`. The React Compiler refuses a read of
  `sticky.ref`, because it takes the object for a ref.
- The dust of an element on the viewport stays in place on the screen while the
  page scrolls, and an attractor on the page still pulls it in. The layer keeps
  the viewport's `<canvas>` element for as long as the dust lives. To put only
  the dust of an element on the viewport, while the element stays on the page,
  pass `useDust` the option `attachment: "viewport"`. An example is the burst of
  a link that scrolls the page. Do not declare an attachment for this, and do
  not put a clear box over the element.
- `Portal` already puts its children on the viewport. `HeaderControls`,
  `StickyControls`, a vertical `ScrollMask`, a `Table` with `stickyHeader`,
  `TableHead` and the sheet of `MenuButton` declare their own attachments.
- The layer puts the two `<canvas>` elements of a Scroll region at the end of
  the region's content box, on `layer.effect` in the surrounding stacking
  context. Chrome in the scroller that must stay over the effects, such as a
  close button, goes on `layer.raised`.
- A sticky box in a Scroll region sticks to the region's scroller.
  `useEffectSticky` takes that scroller from the attachment context and watches
  the box against it, so the plane and the attachment follow the same rule as on
  the page. While the box is stuck, its effects draw on the region's parent
  attachment. Do not add a `<canvas>` element for a sticky box or for a scroller.
- The bands scroll on the block axis only. A scroller that scrolls only on the
  inline axis is not a Scroll region. After each scroll, the layer measures the
  elements in a region again, one frame late.
- Each Scroll region with `<canvas>` elements holds two bands in memory. The
  number of regions shown at one time has no limit.

## Give an effect the content

An effect can draw the content of an element from a snapshot, bent through the
effect's own surface. The liquid bends the labels of a SegmentedControl, the
TabView rail and the TabBar this way, and `usePond` bends the content of an
OptionCard. Both read the content with `contentAt` and bend it with
`refractionOffset`. Without WebGPU, nothing bends.

`TextSwap` turns one text into another, such as an original into its
translation. It registers both texts, and the Spectrum effect draws both
snapshots. An effect like this, which hides content of the page, must not own
the time: the component runs the timers, so that the text always comes to rest,
also when the effect never draws it.

- Put `data-effect-content` on the element that the effect hook registers. The
  snapshot holds the element's children in their places, without the element's
  own fill, border, shadow and outline. That is the surface under the content.
- Put `data-effect-omit` on each part that the effect draws itself. Give it no
  value for a part whose content goes too, such as an indicator or a hover
  fill. Give it the value `"surface"` for a part that loses its own fill,
  border, shadow and outline but keeps its content, such as a segment.
- Also put `data-effect-omit` with no value on each part that moves in every
  frame while the effect draws, such as the selected fill of an OptionCard or
  its selection mark. A snapshot takes several frames, so it cannot follow that
  motion. The page draws such a part, and the effect does not bend it.
- The effect chooses the mode.
  - With `"cover"`, the effect can draw the surface under the content, so it
    draws over the page's content where it needs to.
  - With `"own"`, the effect cannot draw that surface (Glass does this), so it
    draws the content of the parts that it names, or of the whole element. Each
    of them has `data-effect-content-drawn` while it does. Hide the children of
    a marked part with `filter: opacity(0)`, and keep the part's own fill and
    focus ring. The snapshot does not copy `filter`. Any other way to hide the
    content hides it in the snapshot too.
- The snapshot copies the computed styles of each element. It does not copy
  pseudo-elements, `filter`, `background-image` or `box-shadow`, and it shows
  each child without the child's own transform. It is in the px of the element
  without the element's own transform, and the effect draws it in the
  transformed box. So the element can move and scale, as an OptionCard does
  when it sinks under the finger.
- In an effect, call `frame.drawContent(record, mode, parts)` in `update`, in
  each frame where the effect draws over the content. In `"own"` mode, name only
  the parts that the effect reaches, such as the segments near the liquid, so
  that the page draws the others. Keep a part in the list until the effect has
  left it. The call returns `false` while the element has no snapshot, and then
  you draw none of the content.
- In the shader, `contentAt(element, page)` reads the content at a page point.
  Read it at that point plus the effect's own bend, such as `refractionOffset`
  of the effect's surface.
- The layer draws the snapshot again when the content, a stylesheet, a font or
  the theme changes. It also draws it again in each frame where an effect draws
  while a transition in the content runs. Do not ask for a snapshot yourself.
  When an effect makes a texture of its own from the snapshot, it makes it again
  when `frame.contentImage(record)` changes.

## Why

The scroll `<canvas>` elements sit in the scrolled content of the page or of a
Scroll region, so the compositor moves them with the content. The viewport
`<canvas>` elements stay with the viewport. An effect on the right attachment
needs no measuring on scroll. Measuring on scroll is one frame late, so the
effect lags. A sticky box changes attachment only when it sticks or lets go, and
only that one frame is late.

## Check

In development, the layer warns once in the console for each element whose
declaration disagrees with where the browser lays it out. Two examples are
`<div> has a fixed ancestor, but no <EffectAttachment value="viewport">
declares it` and `<div> is in the scroller <div>, but no useScrollRegion
declares it`. Fix the declaration. Do not add measuring. The check never chooses
a `<canvas>` element, and it does nothing in production. A modal occluder locks
the page, so inside it a box in the document can declare
`<EffectAttachment value="viewport">` without a fixed box.

`?effects=debug` shows each band and each registered element: green on the page
and in a Scroll region, orange on the viewport.
