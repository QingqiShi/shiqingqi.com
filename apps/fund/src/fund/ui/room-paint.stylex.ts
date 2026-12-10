import * as stylex from "@stylexjs/stylex";

/**
 * The colours of the room's walls, floor and furniture: day colours on a
 * light page and night colours on a dark one. A part that only one of them has, such as the
 * sun or the stars, is transparent in the other. The agents, the bubbles and
 * the whiteboard's writing keep their own inks, as Buddy's do.
 */
export const roomPaint = stylex.create({
  wall: { fill: "light-dark(#F6EEDF, #2A2621)" },
  wallStripe: { fill: "light-dark(#EFE3CD, #25211D)" },
  trim: { fill: "light-dark(#E2CFAE, #1E1B17)" },
  floor: { fill: "light-dark(#E8D0A9, #2F2821)" },
  plank: { fill: "light-dark(#DDC195, #28221C)" },
  meetingWall: { fill: "light-dark(#EAF0F1, #23272A)" },
  meetingStripe: { fill: "light-dark(#E0E8EA, #1F2326)" },
  meetingTrim: { fill: "light-dark(#C7D4D8, #191C1F)" },
  carpet: { fill: "light-dark(#CBD2DC, #272B33)" },
  carpetDot: { fill: "light-dark(#BEC6D2, #22262D)" },
  skyTop: { stopColor: "light-dark(#6DBBEA, #121A33)" },
  skyBottom: { stopColor: "light-dark(#C9E9FA, #26345C)" },
  windowFrame: { fill: "light-dark(#B99A72, #4B3E2F)" },
  sun: { fill: "light-dark(#FFE27A, transparent)" },
  cloud: { fill: "light-dark(#FFFFFF, transparent)" },
  moon: { fill: "light-dark(transparent, #FFF3C4)" },
  moonShadow: { fill: "light-dark(transparent, #121A33)" },
  star: { fill: "light-dark(transparent, #FFF6D6)" },
  board: { fill: "light-dark(#FFFFFF, #D8D3C8)" },
  boardFrame: { fill: "light-dark(#9AA3AD, #5D646C)" },
  clockRim: { fill: "light-dark(#6B5A48, #9C8B75)" },
  clockFace: { fill: "light-dark(#FFFDF6, #D8D3C8)" },
  plant: { fill: "light-dark(#5BA35A, #3E7A3E)" },
  pot: { fill: "light-dark(#C46A4A, #8A4A35)" },
  deskTop: { fill: "light-dark(#C9935B, #7A5838)" },
  deskEdge: { fill: "light-dark(#9C6A3C, #56391F)" },
  deskFront: { fill: "light-dark(#B37E4A, #684A2E)" },
  tableRim: { fill: "light-dark(#6B4A2A, #3E2A17)" },
  chair: { fill: "light-dark(#7A5230, #4A3220)" },
  pmAgent: { fill: "light-dark(#A87A4E, #6A4A30)" },
  lid: { fill: "light-dark(#C7CED8, #8E97A3)" },
  lidEdge: { fill: "light-dark(#7C8794, #55606C)" },
  screenOff: { fill: "light-dark(#AAB3BE, #6B7480)" },
  mug: { fill: "light-dark(#F2F2F2, #CFCFCF)" },
  gaugeFrame: { fill: "light-dark(#6B5A48, #9C8B75)" },
  gaugeTrack: { fill: "light-dark(#FFFDF6, #1E1B17)" },
  gaugeFill: { fill: "light-dark(#3FAE6A, #5FD38A)" },
  gaugeNear: { fill: "light-dark(#E08A1E, #F2A93B)" },
});
