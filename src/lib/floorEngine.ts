import { CustomerToken, OrderPayload, SopStepNode } from "@/types/workflow";
import { StoreFrameItem, evaluateRxCompatibility } from "@/data/storeCatalog";

export interface RxValidationResult {
  valid: boolean;
  errors: string[];
  riskFlags: string[];
}

function parseNumericRx(val?: string): number | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed === "—") return null;
  const cleaned = trimmed.replace(/[°\s]/g, "");
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(cleaned)) return Number.NaN;
  return parseFloat(cleaned);
}

/**
 * Independent clinical Rx policy guard (0ms, deterministic).
 * Blocks impossible or conflicting prescriptions before commit.
 */
export function validateClinicalRx(rx: OrderPayload["rx"]): RxValidationResult {
  const errors: string[] = [];
  const riskFlags: string[] = [];

  const eyes: Array<{ label: string; eye: OrderPayload["rx"]["left"] }> = [
    { label: "OS [LEFT]", eye: rx.left },
    { label: "OD [RIGHT]", eye: rx.right },
  ];

  for (const { label, eye } of eyes) {
    const sph = parseNumericRx(eye.sph);
    if (sph === null || Number.isNaN(sph) || sph < -20 || sph > 20) {
      errors.push(`${label} SPH "${eye.sph}" out of clinical range (-20.00 to +20.00).`);
    } else if (Math.abs(sph) >= 4.0) {
      riskFlags.push(`HIGH_MYOPIA_${label.slice(0, 2)}`);
    }

    const cyl = parseNumericRx(eye.cyl);
    if (cyl === null || Number.isNaN(cyl) || cyl < -10 || cyl > 10) {
      errors.push(`${label} CYL "${eye.cyl}" out of clinical range (-10.00 to +10.00).`);
    } else if (Math.abs(cyl) >= 2.0) {
      riskFlags.push(`HIGH_ASTIGMATISM_${label.slice(0, 2)}`);
    }

    const axis = parseNumericRx(eye.axis);
    if (axis === null || Number.isNaN(axis) || axis < 0 || axis > 180) {
      errors.push(`${label} AXIS "${eye.axis}" must be between 0° and 180°.`);
    }

    if (eye.add) {
      const add = parseNumericRx(eye.add);
      if (add !== null && (Number.isNaN(add) || add < 0.5 || add > 3.5)) {
        errors.push(`${label} ADD "${eye.add}" out of clinical range (+0.50 to +3.50).`);
      } else if (add !== null) {
        riskFlags.push("PROGRESSIVE_ADD");
      }
    }
  }

  const pd = parseNumericRx(rx.pd.replace(/mm/i, ""));
  if (pd === null || Number.isNaN(pd) || pd < 48 || pd > 78) {
    errors.push(`PD "${rx.pd}" out of clinical range (48mm to 78mm).`);
  }

  return {
    valid: errors.length === 0,
    errors,
    riskFlags: Array.from(new Set(riskFlags)),
  };
}

export interface StoreStockResolution {
  requestedFrame: StoreFrameItem;
  isAvailable: boolean;
  isRxCompatible: boolean;
  recommendedSubstitute: StoreFrameItem | null;
  nextStepInstruction: string;
  lensRecommendation: string;
  pricingQuote: {
    frameInr: number;
    lensInr: number;
    goldMembershipInr: number;
    bogoSavingsInr: number;
    totalWithGoldInr: number;
    totalStandardInr: number;
  };
}

/**
 * Traverses CustomerToken -> Rx -> StoreFrameCatalog -> Stock & Compatibility rules
 * to pick the next right retail action (including out-of-stock substitution).
 */
export function resolveStoreNextStep(
  token: CustomerToken,
  catalog: StoreFrameItem[],
  requestedFrameId: string
): StoreStockResolution {
  const requestedFrame =
    catalog.find((f) => f.frameId === requestedFrameId) ?? catalog[0];
  const compat = evaluateRxCompatibility(token, requestedFrame);
  const isAvailable = (requestedFrame.stockCount ?? 1) > 0;

  let recommendedSubstitute: StoreFrameItem | null = null;
  if (!isAvailable || !compat.compatible) {
    recommendedSubstitute =
      catalog.find(
        (f) =>
          f.frameId !== requestedFrame.frameId &&
          (f.stockCount ?? 1) > 0 &&
          evaluateRxCompatibility(token, f).compatible
      ) ?? null;
  }

  const maxSph = Math.max(
    Math.abs(parseFloat(token.rx.left.sph) || 0),
    Math.abs(parseFloat(token.rx.right.sph) || 0)
  );
  const lensRecommendation =
    token.lensType === "PROGRESSIVE"
      ? "PROGRESSIVE DIGITAL FREEFORM + HONEYCOMB BLU-CUT"
      : maxSph >= 4.0
      ? "1.67 HIGH-INDEX + SELFIE ANTI-GLARE (I-SEAL)"
      : "1.56 HYDRO-AR + SELFIE ANTI-GLARE";

  let nextStepInstruction = `PULL ${requestedFrame.model.toUpperCase()} FROM ${requestedFrame.rackLocation}`;
  if (!isAvailable && recommendedSubstitute) {
    nextStepInstruction = `OUT OF STOCK — OFFER SUBSTITUTE: ${recommendedSubstitute.model.toUpperCase()} AT ${recommendedSubstitute.rackLocation}`;
  } else if (!compat.compatible && recommendedSubstitute) {
    nextStepInstruction = `RX INCOMPATIBLE — SWITCH TO ${recommendedSubstitute.model.toUpperCase()} AT ${recommendedSubstitute.rackLocation}`;
  }

  const lensInr =
    token.lensType === "PROGRESSIVE"
      ? 5490
      : maxSph >= 4.0
      ? 3500
      : 1500;
  const goldMembershipInr = 700;
  const frameInr = requestedFrame.priceInr;
  const totalStandardInr = frameInr + lensInr;
  const bogoSavingsInr = frameInr;
  const totalWithGoldInr = totalStandardInr + goldMembershipInr;

  return {
    requestedFrame,
    isAvailable,
    isRxCompatible: compat.compatible,
    recommendedSubstitute,
    nextStepInstruction,
    lensRecommendation,
    pricingQuote: {
      frameInr,
      lensInr,
      goldMembershipInr,
      bogoSavingsInr,
      totalWithGoldInr,
      totalStandardInr,
    },
  };
}

/**
 * Compact Context Graph slice for LLM routes (replaces raw JSON dumps).
 */
export function buildContextGraphSlice(params: {
  mode: string;
  role: string;
  order: OrderPayload | null;
  currentStep: SopStepNode | null;
  activeLock: string | null;
}): Record<string, unknown> {
  const { mode, role, order, currentStep, activeLock } = params;
  if (!order) {
    return { mode, role, state: "STANDBY", activeLock };
  }
  const rxValidation = validateClinicalRx(order.rx);
  return {
    entityOrder: {
      id: order.orderId,
      frame: `${order.brand} ${order.model} (${order.frameType})`,
      priority: order.priority ?? "STANDARD",
    },
    rxGraph: {
      left: `${order.rx.left.sph}/${order.rx.left.cyl}x${order.rx.left.axis}`,
      right: `${order.rx.right.sph}/${order.rx.right.cyl}x${order.rx.right.axis}`,
      pd: order.rx.pd,
      clinicalFlags: rxValidation.riskFlags,
    },
    stationStep: currentStep
      ? {
          id: currentStep.stepId,
          title: currentStep.title,
          validatedBy: currentStep.validatedBy,
          threshold: currentStep.thresholdRule?.enabled
            ? `${currentStep.thresholdRule.minValid}..${currentStep.thresholdRule.maxValid} ${currentStep.thresholdRule.unit}`
            : null,
        }
      : null,
    activeLock,
  };
}
