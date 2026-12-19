import { OrderPayload } from "@/types/workflow";

export const MOCK_ORDERS: OrderPayload[] = [
  {
    orderId: "LK-8842",
    brand: "Vincent Chase",
    model: "VC E14920",
    frameType: "Full-Rim Acetate",
    material: "Italian Cellulose Acetate",
    color: "Matte Obsidian",
    trayBin: "BIN-A04",
    slaTargetSec: 90,
    priority: "STANDARD",
    preferredMode: "factory",
    rxType: "SINGLE VISION",
    expectedBarcodes: {
      leftLens: "LNS-L-8842",
      rightLens: "LNS-R-8842",
      awb: "AWB-BD-8842",
    },
    dispatchBin: {
      code: "BIN C4",
      carrier: "STANDARD COURIER",
    },
    customerPhoneLast4: "4829",
    rx: {
      left: {
        sph: "-2.25",
        cyl: "-0.75",
        axis: "090°",
        coating: "HYDRO-AR + UV400",
      },
      right: {
        sph: "-2.00",
        cyl: "-0.50",
        axis: "085°",
        coating: "HYDRO-AR + UV400",
      },
      pd: "63.0 mm",
    },
  },
  {
    orderId: "LK-9104",
    brand: "John Jacobs",
    model: "JJ T9012",
    frameType: "Rimless Titanium",
    material: "Beta-Titanium Alloy",
    color: "Brushed Gunmetal",
    trayBin: "BIN-B11",
    slaTargetSec: 60,
    priority: "RUSH",
    preferredMode: "factory",
    rxType: "HIGH ASTIGMATISM",
    expectedBarcodes: {
      leftLens: "LNS-L-9104",
      rightLens: "LNS-R-9104",
      awb: "AWB-BD-9104",
    },
    dispatchBin: {
      code: "BIN A2",
      carrier: "BLUEDART EXPRESS",
      cutoff: "9PM CUTOFF",
    },
    customerPhoneLast4: "9104",
    rx: {
      left: {
        sph: "-4.50",
        cyl: "-2.75",
        axis: "175°",
        coating: "1.67 HIGH-INDEX AR",
      },
      right: {
        sph: "-4.25",
        cyl: "-2.50",
        axis: "180°",
        coating: "1.67 HIGH-INDEX AR",
      },
      pd: "65.5 mm",
    },
  },
  {
    orderId: "LK-7721",
    brand: "Lenskart Hustlr",
    model: "HS E15501",
    frameType: "Full-Rim TR-90",
    material: "TR-90 Polymer",
    color: "Deep Graphite",
    trayBin: "BIN-C02",
    slaTargetSec: 90,
    priority: "STANDARD",
    preferredMode: "store",
    rxType: "BLUE-CUT",
    expectedBarcodes: {
      leftLens: "LNS-L-7721",
      rightLens: "LNS-R-7721",
      awb: "AWB-BD-7721",
    },
    dispatchBin: {
      code: "BIN C4",
      carrier: "STANDARD COURIER",
    },
    customerPhoneLast4: "7721",
    rx: {
      left: {
        sph: "+1.25",
        cyl: "-0.25",
        axis: "045°",
        coating: "BLU-CUT 420NM",
      },
      right: {
        sph: "+1.50",
        cyl: "-0.25",
        axis: "040°",
        coating: "BLU-CUT 420NM",
      },
      pd: "61.0 mm",
    },
  },
  {
    orderId: "LK-5509",
    brand: "Lenskart Air Flex",
    model: "LA E13884",
    frameType: "Half-Rim Nylon",
    material: "Ultem + Stainless Steel",
    color: "Matte Slate",
    trayBin: "BIN-A12",
    slaTargetSec: 90,
    priority: "STANDARD",
    preferredMode: "factory",
    rxType: "PROGRESSIVE",
    expectedBarcodes: {
      leftLens: "LNS-L-5509",
      rightLens: "LNS-R-5509",
      awb: "AWB-BD-5509",
    },
    dispatchBin: {
      code: "BIN C4",
      carrier: "STANDARD COURIER",
    },
    customerPhoneLast4: "5509",
    rx: {
      left: {
        sph: "-1.50",
        cyl: "-0.50",
        axis: "015°",
        add: "+1.75",
        coating: "ANTI-GLARE + PHOTOCHROMIC",
      },
      right: {
        sph: "-1.75",
        cyl: "-0.50",
        axis: "010°",
        add: "+1.75",
        coating: "ANTI-GLARE + PHOTOCHROMIC",
      },
      pd: "64.0 mm",
    },
  },
  {
    orderId: "LK-6318",
    brand: "Hooper",
    model: "HP E14210",
    frameType: "Full-Rim Acetate",
    material: "Flexi-Acetate",
    color: "Cobalt Navy",
    trayBin: "BIN-C09",
    slaTargetSec: 90,
    priority: "STANDARD",
    preferredMode: "store",
    rxType: "BIFOCAL",
    expectedBarcodes: {
      leftLens: "LNS-L-6318",
      rightLens: "LNS-R-6318",
      awb: "AWB-BD-6318",
    },
    dispatchBin: {
      code: "BIN C4",
      carrier: "STANDARD COURIER",
    },
    customerPhoneLast4: "6318",
    rx: {
      left: {
        sph: "+0.75",
        cyl: "-0.50",
        axis: "090°",
        add: "+2.00",
        coating: "CR-39 SCRATCH-RESIST",
      },
      right: {
        sph: "+0.50",
        cyl: "-0.25",
        axis: "095°",
        add: "+2.00",
        coating: "CR-39 SCRATCH-RESIST",
      },
      pd: "59.5 mm",
    },
  },
  {
    orderId: "LK-4092",
    brand: "Owndays Studio",
    model: "OD T8821",
    frameType: "Rimless Titanium",
    material: "Japanese Titanium",
    color: "Raw Silver",
    trayBin: "BIN-B01",
    slaTargetSec: 60,
    priority: "RUSH",
    preferredMode: "store",
    rxType: "HIGH MYOPIA",
    expectedBarcodes: {
      leftLens: "LNS-L-4092",
      rightLens: "LNS-R-4092",
      awb: "AWB-BD-4092",
    },
    dispatchBin: {
      code: "BIN A2",
      carrier: "BLUEDART EXPRESS",
      cutoff: "9PM CUTOFF",
    },
    customerPhoneLast4: "4092",
    rx: {
      left: {
        sph: "-6.00",
        cyl: "-1.50",
        axis: "165°",
        coating: "1.74 ULTRA-THIN AR",
      },
      right: {
        sph: "-5.75",
        cyl: "-1.25",
        axis: "170°",
        coating: "1.74 ULTRA-THIN AR",
      },
      pd: "62.5 mm",
    },
  },
];

export function findOrderByCode(rawCode: string): OrderPayload | undefined {
  const trimmed = rawCode.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as { orderId?: string };
      if (parsed.orderId) {
        const target = parsed.orderId.trim().toUpperCase();
        return MOCK_ORDERS.find((o) => o.orderId.toUpperCase() === target);
      }
    } catch {
      // Fall through to string matching
    }
  }

  const normalized = trimmed.toUpperCase();
  return MOCK_ORDERS.find(
    (order) =>
      order.orderId.toUpperCase() === normalized ||
      normalized.includes(order.orderId.toUpperCase())
  );
}
