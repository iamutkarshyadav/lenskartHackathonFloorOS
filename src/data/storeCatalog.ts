import { CustomerToken } from "@/types/workflow";

export interface StoreFrameItem {
  frameId: string;
  brand: string;
  model: string;
  frameType: "Full-Rim Acetate" | "Rimless Titanium" | "Half-Rim Nylon" | "Full-Rim TR-90";
  rackLocation: string;
  color: string;
  maxRecommendedSph: number;
  priceInr: number;
  stockCount: number;
}

export const STORE_FRAME_CATALOG: StoreFrameItem[] = [
  {
    frameId: "FRM-VC-101",
    brand: "Vincent Chase",
    model: "VC E14920",
    frameType: "Full-Rim Acetate",
    rackLocation: "WALL B // RACK 03",
    color: "Matte Obsidian",
    maxRecommendedSph: 8.0,
    priceInr: 1999,
    stockCount: 6,
  },
  {
    frameId: "FRM-HS-204",
    brand: "Lenskart Hustlr",
    model: "HS E15501",
    frameType: "Full-Rim TR-90",
    rackLocation: "WALL A // RACK 01",
    color: "Deep Graphite",
    maxRecommendedSph: 6.5,
    priceInr: 2499,
    stockCount: 4,
  },
  {
    frameId: "FRM-AF-309",
    brand: "Lenskart Air Flex",
    model: "LA E13884",
    frameType: "Half-Rim Nylon",
    rackLocation: "WALL C // RACK 05",
    color: "Matte Slate",
    maxRecommendedSph: 4.0,
    priceInr: 2999,
    stockCount: 0,
  },
  {
    frameId: "FRM-JJ-412",
    brand: "John Jacobs",
    model: "JJ T9012",
    frameType: "Rimless Titanium",
    rackLocation: "CASE D // BAY 02",
    color: "Brushed Gunmetal",
    maxRecommendedSph: 3.0,
    priceInr: 4999,
    stockCount: 2,
  },
];

export const MOCK_WALKIN_TOKENS: CustomerToken[] = [
  {
    tokenId: "TKN-104",
    customerName: "AARAV SHARMA",
    timestamp: "2026-12-19T05:30:00.000Z",
    lensType: "SINGLE VISION",
    source: "walk-in",
    status: "WAITING",
    rx: {
      left: {
        sph: "-4.50",
        cyl: "-1.25",
        axis: "175°",
        coating: "1.67 HIGH-INDEX AR",
      },
      right: {
        sph: "-4.25",
        cyl: "-1.00",
        axis: "180°",
        coating: "1.67 HIGH-INDEX AR",
      },
      pd: "64.0 mm",
    },
  },
  {
    tokenId: "TKN-108",
    customerName: "PRIYA NAIR",
    timestamp: "2026-12-19T05:45:00.000Z",
    lensType: "PROGRESSIVE",
    source: "walk-in",
    status: "WAITING",
    rx: {
      left: {
        sph: "-1.50",
        cyl: "-0.50",
        axis: "015°",
        add: "+1.75",
        coating: "ANTI-GLARE + BLU-CUT",
      },
      right: {
        sph: "-1.75",
        cyl: "-0.50",
        axis: "010°",
        add: "+1.75",
        coating: "ANTI-GLARE + BLU-CUT",
      },
      pd: "62.5 mm",
    },
  },
];

export function evaluateRxCompatibility(
  token: CustomerToken,
  frame: StoreFrameItem
): { compatible: boolean; note: string } {
  const maxSph = Math.max(
    Math.abs(parseFloat(token.rx.left.sph) || 0),
    Math.abs(parseFloat(token.rx.right.sph) || 0)
  );
  if (maxSph > frame.maxRecommendedSph) {
    return {
      compatible: false,
      note: `AVOID ${frame.frameType.toUpperCase()} FOR ${maxSph.toFixed(2)}D EDGE THICKNESS`,
    };
  }
  if (token.lensType === "PROGRESSIVE" && frame.frameType === "Rimless Titanium") {
    return {
      compatible: false,
      note: "CORRIDOR HEIGHT RISK — PREFER FULL-RIM ACETATE",
    };
  }
  return {
    compatible: true,
    note: "RX-SAFE FIT // OPTIMAL BEVEL DEPTH",
  };
}

export function getLensUpgradeCue(token: CustomerToken): string {
  const maxSph = Math.max(
    Math.abs(parseFloat(token.rx.left.sph) || 0),
    Math.abs(parseFloat(token.rx.right.sph) || 0)
  );
  if (maxSph >= 4.0) {
    return "RECOMMEND 1.67 HIGH-INDEX + ANTI-GLARE (REDUCES EDGE THICKNESS 35%)";
  }
  if (token.lensType === "PROGRESSIVE") {
    return "RECOMMEND DIGITAL FREEFORM PROGRESSIVE + BLUE-CUT 420NM";
  }
  return "RECOMMEND BLU-CUT 420NM + HYDROPHOBIC AR COATING";
}
