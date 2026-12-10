---
name: effect-layer
description: How elements join the @tuja/ui WebGPU effect layer. Consult before you add or move an effect hook (useRipple, useLiquid, useRingLight, useDust, useLightBeam, useBlackHole, useDustAttractor, useEffectElement, useEffectContainer, useEffectOccluder, useEffectSticky, useScrollRegion), before you make a fixed, sticky or scrolling surface that can hold controls with effects (Switch, SegmentedControl, TabView, Toast), before an effect draws or bends the content of an element (data-effect-content, contentAt), and before you add a <canvas> element anywhere in packages/ui.
---

# Effect layer

The layer is global. `EffectLayerProvider` mounts it one time. Every
`<canvas>` element belongs to an **Effect attachment**: the viewport or a
**Scroll region**. The page is the root Scroll region. A `<canvas>` element
never belongs to an element. A component never adds a `<canvas>` element.

## Join

- An element joins through the ref of an effect hook. Nothing else.
- `useEffectContainer` + `<EffectContainer>` clip effects to a box and keep them apart.
- `useEffectOccluder` hides the effects under a surface that shows over the page.
  Use `useEffectOccluder({ modal: true })` for a surface that locks the page, such
  as a sheet or a modal dialog. While it shows, the layer
  frees the `<canvas>` elements of the page and of each Scroll region under it.

## Declare the attachment

The attachment comes from the nearest `EffectAttachment` above the effect hook in the
React tree, also through a portal. Measurement gives only the geometry. It
does not choose the `<canvas>` element.

| The box…                                                       | Declare                                                                                                                                                                                   |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| scrolls with the page                                          | nothing (default)                                                                                                                                                                         |
| is fixed to the viewport                                       | `<EffectAttachment value="viewport">`                                                                                                                                                     |
| is fixed by its bottom inset only                              | `<EffectAttachment value="viewport-bottom">`                                                                                                                                              |
| is `position: sticky` against the page                         | `const sticky = useEffectSticky()`: its `ref` and `css` on the sticky box, `<EffectAttachment value={sticky}>` inside                                                                     |
| is a scroller with effects inside                              | `useScrollRegion()`: `scroller` ref on the scroller, `content` ref on one `position: relative` box that holds all of the scrolled content, and `<EffectAttachment value={region}>` inside |
| is `position: sticky` in a Scroll region                       | `useEffectSticky()` as against the page, inside `<EffectAttachment value={region}>`                                                                                                       |
| is fixed at one breakpoint and sticky at another               | `useEffectSticky()`: a fixed box at its inset counts as stuck                                                                                                                             |
| holds fixed or sticky boxes (a preview box with a `transform`) | `<EffectAttachment value="containing-block">`                                                                                                                                             |

- A sticky box is right under the effects while it is not stuck, and on its
  own plane (`raised` for sticky chrome) while it is stuck. Its plane comes
  only from the `css` of `useEffectSticky`, after the box's own styles, so
  the plane and the attachment follow one stuck watch. Do not switch the plane
  of a sticky box yourself. Destructure the result
  (`const { ref, isStuck, css } = sticky`) and pass the whole result to
  `EffectAttachment`: the React Compiler refuses a read of `sticky.ref`,
  because it sees the object as a ref.
- Dust from an element on the viewport stays in its place on the screen
  while the page scrolls, and an attractor on the page still pulls it in. The
  layer keeps the viewport's `<canvas>` element while the dust lives. To
  put only the dust of an element on the page there, such as the burst of
  a link that scrolls the page, give `useDust` the option
  `attachment: "viewport"`. Do not declare an attachment for this, and do not put
  a clear box over the element.
- `Portal` already puts its children on the viewport. `HeaderControls`,
  `StickyControls`, a vertical `ScrollMask`, a
  `Table` with `stickyHeader`, `TableHead` and the sheet of `MenuButton`
  declare their own attachments.
- The layer puts the two `<canvas>` elements of a Scroll region at the end of
  its content box, on `layer.effect` in the stacking context around it. Put
  chrome in the scroller that must stay over the effects, such as a close
  button, on `layer.raised`.
- A sticky box in a Scroll region sticks to the region's scroller.
  `useEffectSticky` takes that scroller from the attachment context and watches
  the box against it, so the box's plane and attachment follow the same rule as
  on the page. While the box is stuck, its effects draw on the region's
  parent attachment. Do not add a `<canvas>` element for a sticky box or for a
  scroller.
- The bands scroll on the block axis only. A scroller that scrolls only on
  the inline axis is not a Scroll region. The layer measures the elements in
  it again after each scroll, one frame late.
- Each Scroll region with `<canvas>` elements holds two bands in memory.
  There is no limit on how many show at one time.

## Give an effect the content

An effect can draw the content of an element from a snapshot, bent through
its own surface. The liquid bends the labels of a SegmentedControl, the
TabView rail and the TabBar this way, and `usePond` bends the content of an
OptionCard. Both read the content with `contentAt` and bend it with
`refractionOffset`. Without WebGPU, nothing bends.

- Put `data-effect-content` on the element that the effect hook registers.
  The snapshot holds its children in their places, without the element's
  own fill, border, shadow and outline: the surface under the content.
- Put `data-effect-omit` on each part that the effect draws itself: with no
  value for a part and all of its content, such as an indicator or a hover
  fill, and with `"surface"` for a part whose own fill, border, shadow and
  outline go but whose content stays, such as a segment.
- Also put `data-effect-omit` with no value on each part that moves in each
  frame while the effect draws, such as the selected fill of an OptionCard
  or its selection mark. A snapshot takes some frames, so it cannot follow
  that motion. The page draws such a part, and the effect does not bend it.
- The effect chooses the mode. With `"cover"`, it can draw the surface under
  the content, so it draws over the content of the page where it needs to.
  With `"own"`, it cannot draw that surface, such as Glass, so it draws the
  content of the parts that it names, or of the whole element, and each of
  them has `data-effect-content-drawn` while it does. Hide the children of a
  marked part then with `filter: opacity(0)`, and keep the part's own fill
  and focus ring. The snapshot does not copy `filter`. Any other way to hide
  the content hides it in the snapshot too.
- The snapshot copies the computed styles of each element. It does not copy
  pseudo-elements, `filter`, `background-image` or `box-shadow`, and it
  shows each child without the child's own transform. It is in the px of the
  element without the element's own transform, and the effect draws it in
  the transformed box, so the element can move and scale, such as an
  OptionCard that sinks under the finger.
- In an effect, call `frame.drawContent(record, mode, parts)` in `update`
  in each frame that it draws over the content. In `"own"` mode, name only
  the parts that the effect reaches, such as the segments near the liquid,
  so the page draws the others, and keep a part until the effect has left
  it. It returns `false` while the element has no snapshot: then draw
  nothing of the content. In the shader,
  `contentAt(element, page)` reads the content at a page point. Read it at
  the point plus the effect's own bend, such as `refractionOffset` of the
  effect's surface.
- The layer draws the snapshot again when the content, a stylesheet, a font
  or the theme changes, and in each frame that an effect draws while a
  transition in the content runs. Do not ask for a snapshot yourself.

## Why

The scroll `<canvas>` elements sit in the scrolled content of the page or of
a Scroll region, so the compositor moves them with the content, and the
viewport `<canvas>` elements stay with the viewport. An effect on the right attachment needs no measurement
on scroll. A measurement on scroll is one frame late, and the effect lags.
A sticky box changes attachment only when it sticks or lets go, and only that one
frame is late.

## Check

In development, the layer warns in the console one time for each element
whose declaration does not agree with where the browser lays it out, for
example `<div> has a fixed ancestor, but no <EffectAttachment value="viewport">
declares it`, or `<div> is in the scroller <div>, but no useScrollRegion
declares it`. Fix the declaration. Do not add measuring. The check never
chooses a `<canvas>` element, and it does nothing in production. A modal
occluder locks the page, so in it a box in the document can declare
`<EffectAttachment value="viewport">` without a fixed box.

`?effects=debug` shows each band and each registered element: green on the
page and in a Scroll region, orange on the viewport.
