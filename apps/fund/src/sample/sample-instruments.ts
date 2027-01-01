import type { InstrumentProfile } from "#src/fund/market/types.ts";
import { BENCHMARK_SYMBOL } from "#src/fund/trading-terms.ts";

export interface SampleInstrument extends InstrumentProfile {
  /** The course of the price: the trading days before the sample's last session (0), and the price in USD then. */
  course: readonly (readonly [daysBefore: number, price: number])[];
  /** How far the price strays from its course, as a fraction of it. */
  sway: number;
}

/** The companies of the sample fund, none of which exists, and an invented level of the benchmark. */
export const SAMPLE_INSTRUMENTS: Readonly<Record<string, SampleInstrument>> = {
  [BENCHMARK_SYMBOL]: {
    name: "S&P 500",
    sector: null,
    industry: null,
    course: [
      [140, 4880],
      [86, 5000],
      [70, 5070],
      [55, 4940],
      [40, 5075],
      [20, 5190],
      [9, 5150],
      [0, 5265],
    ],
    sway: 0.004,
  },
  HLDG: {
    name: "Halden Grid",
    sector: "Industrials",
    industry: "Electrical Equipment & Parts",
    course: [
      [140, 71],
      [86, 83],
      [60, 92],
      [44, 88],
      [25, 102],
      [9, 99],
      [0, 108],
    ],
    sway: 0.014,
  },
  KSTW: {
    name: "Kestwick Optics",
    sector: "Information Technology",
    industry: "Communication Equipment",
    course: [
      [140, 128],
      [86, 141],
      [62, 157],
      [46, 137],
      [22, 159],
      [8, 154],
      [0, 166],
    ],
    sway: 0.017,
  },
  CVNE: {
    name: "Corvane Semiconductor",
    sector: "Information Technology",
    industry: "Semiconductors",
    course: [
      [140, 192],
      [77, 209],
      [50, 226],
      [30, 206],
      [11, 187],
      [0, 197],
    ],
    sway: 0.016,
  },
  MRDX: {
    name: "Meridia Diagnostics",
    sector: "Health Care",
    industry: "Diagnostics & Research",
    course: [
      [140, 60],
      [69, 64],
      [40, 68],
      [20, 66],
      [0, 71],
    ],
    sway: 0.009,
  },
  TRNH: {
    name: "Tarnholt Software",
    sector: "Information Technology",
    industry: "Software - Application",
    course: [
      [140, 109],
      [52, 118],
      [30, 125],
      [10, 121],
      [0, 129],
    ],
    sway: 0.011,
  },
  JNRW: {
    name: "Juniper Row",
    sector: "Consumer Discretionary",
    industry: "Apparel Retail",
    course: [
      [140, 45],
      [35, 48],
      [15, 50],
      [0, 52.5],
    ],
    sway: 0.01,
  },
  QLLN: {
    name: "Quillon Payments",
    sector: "Financials",
    industry: "Credit Services",
    course: [
      [140, 80],
      [77, 86],
      [30, 97],
      [0, 93],
    ],
    sway: 0.012,
  },
  VSRB: {
    name: "Vesper Robotics",
    sector: "Industrials",
    industry: "Specialty Industrial Machinery",
    course: [
      [140, 48],
      [40, 63],
      [19, 61],
      [0, 57],
    ],
    sway: 0.02,
  },
  BRMR: {
    name: "Brightmoor Airlines",
    sector: "Industrials",
    industry: "Airlines",
    course: [
      [140, 29],
      [69, 27],
      [30, 23.5],
      [0, 21.8],
    ],
    sway: 0.018,
  },
};
