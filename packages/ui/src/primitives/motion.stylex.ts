import * as stylex from "@stylexjs/stylex";

const REDUCED_MOTION = "@media (prefers-reduced-motion: reduce)";

export const motionConstants = stylex.defineConsts({
  REDUCED_MOTION,
});

/**
 * The `animation-play-state` of the looping components, `Spinner` and
 * `Skeleton`. An ancestor can set it to hold their motion still.
 *
 * `animation-play-state` does not inherit, and these components run their
 * animation on an inner element that `css` cannot reach. Without this token a
 * consumer could not pause them at all, although the system otherwise lets a
 * consumer customize every other property. A custom property does inherit, so
 * one declaration on a container reaches every looping descendant, and it can
 * depend on a condition: a gallery tile can hold its specimens still and start
 * them on hover.
 *
 * It lives here, not in a token file for one component, because pausing is
 * not specific to one component the way `width` is specific to a Skeleton. It
 * is the same property for both components, and a token per component would
 * make a consumer look up how to pause each one.
 *
 * The default is `"running"`, so existing callers see no change.
 */
export const motionTokens = stylex.defineVars({
  playState: "running",
});

// `defineConsts`, not a plain object: `@tuja/only-stylex-exports` gives
// the reason. Not `defineVars` either: nothing themes these at runtime.
//
// The scale covers every duration the package actually uses — the short end for
// transitions, `_800` and up for the looping animations in `animate` below and
// the components that roll their own.
export const duration = stylex.defineConsts({
  _75: "75ms",
  _100: "100ms",
  _150: "150ms",
  _200: "200ms",
  _300: "300ms",
  _400: "400ms",
  _500: "500ms",
  _700: "700ms",
  _800: "800ms",
  _1000: "1000ms",
  _1400: "1400ms",
  _1600: "1600ms",
  _2000: "2000ms",
});

export const easing = stylex.defineConsts({
  linear: "linear",
  ease: "ease",
  easeIn: "ease-in",
  easeOut: "ease-out",
  easeInOut: "ease-in-out",
  // The system spring of the motion engine (`springOf(springRoles.surface)`),
  // sampled into `linear()` over 500ms. A test keeps the two the same. At
  // 500ms, a transition moves as the surface role (mass 1) does. A longer or
  // shorter duration changes the speed as a different mass does, and the bounce
  // stays the same. The curve reaches 95% at about a quarter of the duration,
  // so choose a duration of about four times the time that the movement needs
  // to look complete.
  spring:
    "linear(0, 0.116, 0.351, 0.594, 0.79, 0.924, 1.001, 1.037, 1.046, 1.041, 1.03, 1.019, 1.01, 1.004, 1, 0.998, 0.998, 0.998, 0.999, 0.999, 1)",
  // The bezier nearest to `spring`, for a browser without `linear()`.
  springFallback: "cubic-bezier(0.37, 1.14, 0, 1.04)",
  // Symmetric ease for looping attention states (pulse/shimmer), which need a
  // gentler hold at each end than `easeInOut` gives.
  pulse: "cubic-bezier(.4,0,.6,1)",
});

export const transition = stylex.create({
  none: { transition: "none" },
  all: {
    transition: {
      default: `all ${duration._200} ${easing.ease}`,
      [REDUCED_MOTION]: `color ${duration._200} ${easing.ease}, background-color ${duration._200} ${easing.ease}, opacity ${duration._200} ${easing.ease}`,
    },
  },
  colors: {
    transition: `color ${duration._200} ${easing.ease}, background-color ${duration._200} ${easing.ease}, border-color ${duration._200} ${easing.ease}`,
  },
  opacity: {
    transition: `opacity ${duration._200} ${easing.ease}`,
  },
  shadow: {
    transition: `box-shadow ${duration._200} ${easing.ease}`,
  },
  transform: {
    transition: {
      default: `transform ${duration._500} ${easing.spring}`,
      [REDUCED_MOTION]: "none",
    },
  },
  // Fades the themed scrollbar thumb in/out for `scrollbar.autoHide`
  // (layout.stylex.ts). Chromium interpolates `scrollbar-color`; other browsers
  // (and reduced-motion) get an instant swap.
  scrollbarColor: {
    transition: {
      default: `scrollbar-color ${duration._200} ${easing.easeOut}`,
      [REDUCED_MOTION]: "none",
    },
  },
});

const fadeInKeyframes = stylex.keyframes({
  from: { opacity: 0 },
});

const fadeOutKeyframes = stylex.keyframes({
  from: { opacity: 1 },
  to: { opacity: 0 },
});

/**
 * The keyframes of `animate.fadeIn`, for an
 * `animationName` that changes with a condition, such as reduced motion.
 */
export const motionKeyframes = stylex.defineConsts({
  fadeIn: fadeInKeyframes,
});

const slideUpKeyframes = stylex.keyframes({
  from: { transform: "translateY(100%)" },
});

const slideDownKeyframes = stylex.keyframes({
  from: { transform: "translateY(-100%)" },
});

const pulseKeyframes = stylex.keyframes({
  "50%": { opacity: 0.1 },
});

const bounceKeyframes = stylex.keyframes({
  "0%, 80%, 100%": { opacity: 0.3, transform: "scale(0.8)" },
  "40%": { opacity: 1, transform: "scale(1)" },
});

const expandKeyframes = stylex.keyframes({
  from: { gridTemplateRows: "0fr" },
  to: { gridTemplateRows: "1fr" },
});

const collapseKeyframes = stylex.keyframes({
  from: { gridTemplateRows: "1fr" },
  to: { gridTemplateRows: "0fr" },
});

export const animate = stylex.create({
  fadeIn: {
    animationName: fadeInKeyframes,
    animationDuration: duration._200,
    animationTimingFunction: easing.ease,
  },
  fadeOut: {
    animationName: fadeOutKeyframes,
    animationDuration: duration._200,
    animationTimingFunction: easing.ease,
  },
  slideUp: {
    animationName: {
      default: slideUpKeyframes,
      [REDUCED_MOTION]: "none",
    },
    animationDuration: duration._500,
    animationTimingFunction: easing.spring,
  },
  slideDown: {
    animationName: {
      default: slideDownKeyframes,
      [REDUCED_MOTION]: "none",
    },
    animationDuration: duration._500,
    animationTimingFunction: easing.spring,
  },
  pulse: {
    // No infinite motion under reduced-motion (mirrors Skeleton's own guard),
    // so consumers of the preset get the accessible behaviour for free.
    animationName: {
      default: pulseKeyframes,
      [REDUCED_MOTION]: "none",
    },
    animationDuration: duration._2000,
    animationTimingFunction: easing.pulse,
    animationIterationCount: "infinite",
  },
  bounce: {
    animationName: {
      default: bounceKeyframes,
      [REDUCED_MOTION]: "none",
    },
    animationDuration: duration._1400,
    animationTimingFunction: easing.easeInOut,
    animationIterationCount: "infinite",
    animationFillMode: "both",
  },
  expand: {
    display: "grid",
    animationName: expandKeyframes,
    animationDuration: duration._300,
    animationTimingFunction: easing.easeOut,
    animationFillMode: "forwards",
  },
  collapse: {
    display: "grid",
    animationName: collapseKeyframes,
    animationDuration: duration._300,
    animationTimingFunction: easing.easeOut,
    animationFillMode: "forwards",
  },
});
