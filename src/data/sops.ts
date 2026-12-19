import {
  DynamicSopConfig,
  OrderPayload,
  SopCategory,
  SopDefinition,
  SopStep,
  SopStepNode,
  StoreRole,
  WorkflowMode,
} from "@/types/workflow";

export const SOPS_STORAGE_KEY = "lenskart-floor-os:universal-sops";

export const DEFAULT_SOP_DEFINITIONS: SopDefinition[] = [
  {
    id: "sop-factory-std",
    name: "Factory Standard Assembly",
    category: "FACTORY",
    standardCode: "ISO-8980-1 // LK-STD-04",
    isActive: true,
    steps: [
      {
        stepId: "fit_left_lens",
        title: "Fit Left Lens",
        instruction: "FIT LEFT LENS: {{rx.left.sph}} SPH | {{rx.left.coating}}",
        subNote: "Seat bevel into nasal groove first, then snap temporal rim.",
        targetPart: "left_lens",
        targetSec: 20,
        references: {
          images: [],
          docs: [
            {
              id: "doc-l1",
              title: "ISO-8980-1 Axis Alignment Standard",
              contentOrUrl:
                "Maintain cylindrical axis deviation within ±1.0° of optical center mark before snapping temporal bevel.",
              docType: "NOTE",
            },
          ],
        },
        thresholdRule: {
          enabled: true,
          metricName: "Axis Deviation",
          unit: "°",
          minValid: -1.0,
          maxValid: 1.0,
          strictCap: true,
        },
        hardware: {
          cameraAccess: false,
          barcodeInterlock: true,
          expectedBarcodeField: "leftLens",
          voiceEnabled: true,
        },
        validatedBy: "BARCODE_INTERLOCK",
        onPassNextStepId: "fit_right_lens",
        onFailAction: "HOLD_FOR_SUPERVISOR",
      },
      {
        stepId: "fit_right_lens",
        title: "Fit Right Lens",
        instruction: "FIT RIGHT LENS: {{rx.right.sph}} SPH | {{rx.right.coating}}",
        subNote: "Verify axis {{rx.right.axis}} alignment mark before seating.",
        targetPart: "right_lens",
        targetSec: 20,
        references: {
          images: [],
          docs: [
            {
              id: "doc-r1",
              title: "Acetate Bevel Seating Guide",
              contentOrUrl:
                "Ensure zero air-gap along nasal bridge corner; do not force cold acetate rims.",
              docType: "NOTE",
            },
          ],
        },
        hardware: {
          cameraAccess: false,
          barcodeInterlock: true,
          expectedBarcodeField: "rightLens",
          voiceEnabled: true,
        },
        validatedBy: "BARCODE_INTERLOCK",
        onPassNextStepId: "tighten_hinges",
        onFailAction: "HOLD_FOR_SUPERVISOR",
      },
      {
        stepId: "tighten_hinges",
        title: "Tighten Hinges",
        instruction: "TORQUE BOTH TEMPLE HINGES // {{frameType}}",
        subNote:
          "Apply calibrated micro-driver; confirm smooth 90° fold resistance.",
        targetPart: "hinges",
        targetSec: 15,
        references: {
          images: [],
          docs: [
            {
              id: "doc-t1",
              title: "Hinge Torque Spec Sheet (LK-TORQ-02)",
              contentOrUrl:
                "Target torque 0.40 – 0.60 Nm. Exceeding 0.60 Nm risks thread stripping in acetate/titanium barrels.",
              docType: "NOTE",
            },
          ],
        },
        thresholdRule: {
          enabled: true,
          metricName: "Hinge Screw Torque",
          unit: "Nm",
          minValid: 0.4,
          maxValid: 0.6,
          strictCap: true,
        },
        hardware: {
          cameraAccess: false,
          barcodeInterlock: false,
          voiceEnabled: true,
        },
        validatedBy: "THRESHOLD_CHECK",
        onPassNextStepId: "vision_qc",
        onFailAction: "ROUTE_RED_BIN",
      },
      {
        stepId: "vision_qc",
        title: "AI Vision QC",
        instruction: "RUN OPTICAL VISION QC // {{orderId}}",
        subNote:
          "Hold frame inside reticle brackets and say 'VERIFY' or tap Capture.",
        targetPart: "all",
        targetSec: 20,
        references: {
          images: [],
          docs: [],
        },
        hardware: {
          cameraAccess: true,
          cameraPrompt:
            "Inspect lens seating, frame symmetry, and surface scratches on {{frameModel}}.",
          barcodeInterlock: false,
          voiceEnabled: true,
        },
        validatedBy: "AI_VISION",
        onPassNextStepId: "dispatch_bin",
        onFailAction: "ROUTE_RED_BIN",
      },
      {
        stepId: "dispatch_bin",
        title: "Dispatch Bin",
        instruction: "DISPATCH TO {{trayBin}} // {{brand}}",
        subNote: "Place microfiber sleeve and route tray to outbound conveyor.",
        targetPart: "all",
        targetSec: 10,
        references: {
          images: [],
          docs: [],
        },
        hardware: {
          cameraAccess: false,
          barcodeInterlock: true,
          expectedBarcodeField: "awb",
          voiceEnabled: false,
        },
        validatedBy: "BARCODE_INTERLOCK",
        onPassNextStepId: "COMPLETE_ORDER",
        onFailAction: "HOLD_FOR_SUPERVISOR",
      },
    ],
  },
  {
    id: "sop-store-dispenser",
    name: "Store Dispenser Handover",
    category: "STORE_DISPENSER",
    standardCode: "LK-RETAIL-DISP-01",
    isActive: true,
    steps: [
      {
        stepId: "verify_order_rx",
        title: "Verify Order Rx",
        instruction:
          "VERIFY RX: L {{rx.left.sph}} / R {{rx.right.sph}} | PD {{rx.pd}}",
        subNote: "Cross-check lensometer printout against {{orderId}} tray slip.",
        targetPart: "all",
        targetSec: 15,
        references: { images: [], docs: [] },
        hardware: {
          cameraAccess: false,
          barcodeInterlock: false,
          voiceEnabled: true,
        },
        validatedBy: "WORKER_MANUAL",
        onPassNextStepId: "nose_pad_adjust",
        onFailAction: "HOLD_FOR_SUPERVISOR",
      },
      {
        stepId: "nose_pad_adjust",
        title: "Nose Pad Adjust",
        instruction: "ALIGN NOSE BRIDGE & PADS // {{frameType}}",
        subNote:
          "Set 12° pantoscopic tilt and symmetric nasal contact angle.",
        targetPart: "bridge",
        targetSec: 20,
        references: { images: [], docs: [] },
        hardware: {
          cameraAccess: false,
          barcodeInterlock: false,
          voiceEnabled: true,
        },
        validatedBy: "WORKER_MANUAL",
        onPassNextStepId: "temple_fit_check",
        onFailAction: "HOLD_FOR_SUPERVISOR",
      },
      {
        stepId: "temple_fit_check",
        title: "Temple Fit Check",
        instruction: "CHECK TEMPLE TENSION & EAR BEND // {{model}}",
        subNote: "Confirm zero lateral pinch and level 4-point bench touch.",
        targetPart: "hinges",
        targetSec: 20,
        references: { images: [], docs: [] },
        hardware: {
          cameraAccess: false,
          barcodeInterlock: false,
          voiceEnabled: true,
        },
        validatedBy: "WORKER_MANUAL",
        onPassNextStepId: "customer_handover",
        onFailAction: "HOLD_FOR_SUPERVISOR",
      },
      {
        stepId: "customer_handover",
        title: "Customer Handover",
        instruction: "HANDOVER {{orderId}} // {{brand}} {{model}}",
        subNote: "Present case, cleaning cloth, and 1-year alignment card.",
        targetPart: "all",
        targetSec: 15,
        references: { images: [], docs: [] },
        hardware: {
          cameraAccess: false,
          barcodeInterlock: false,
          voiceEnabled: false,
        },
        validatedBy: "WORKER_MANUAL",
        onPassNextStepId: "COMPLETE_ORDER",
        onFailAction: "HOLD_FOR_SUPERVISOR",
      },
    ],
  },
];

export function getAllSops(): SopDefinition[] {
  if (typeof window === "undefined") return DEFAULT_SOP_DEFINITIONS;
  try {
    const raw = window.localStorage.getItem(SOPS_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(
        SOPS_STORAGE_KEY,
        JSON.stringify(DEFAULT_SOP_DEFINITIONS)
      );
      return DEFAULT_SOP_DEFINITIONS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? (parsed as SopDefinition[])
      : DEFAULT_SOP_DEFINITIONS;
  } catch {
    return DEFAULT_SOP_DEFINITIONS;
  }
}

export async function hydrateSopsFromDb(): Promise<SopDefinition[]> {
  const local = getAllSops();
  if (typeof window === "undefined") return local;
  try {
    const res = await fetch("/api/db/sops", { cache: "no-store" });
    if (!res.ok) return local;
    const data = (await res.json()) as {
      storage?: string;
      sops?: SopDefinition[];
    };
    if (data.storage !== "dynamodb" || !Array.isArray(data.sops) || data.sops.length === 0) {
      return local;
    }
    const byId = new Map<string, SopDefinition>();
    for (const s of local) byId.set(s.id, s);
    for (const remote of data.sops) {
      if (remote?.id) byId.set(remote.id, remote);
    }
    const merged = Array.from(byId.values());
    try {
      window.localStorage.setItem(SOPS_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage quota errors
    }
    return merged;
  } catch {
    return local;
  }
}

export function saveSop(sop: SopDefinition): {
  sops: SopDefinition[];
  persisted: boolean;
} {
  const all = getAllSops();
  const exists = all.some((s) => s.id === sop.id);
  let next = exists ? all.map((s) => (s.id === sop.id ? sop : s)) : [sop, ...all];
  if (sop.isActive) {
    next = next.map((s) =>
      s.category === sop.category ? { ...s, isActive: s.id === sop.id } : s
    );
  }
  let persisted = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SOPS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      persisted = false;
    }
    // Non-blocking write-through to DynamoDB API when configured
    fetch("/api/db/sops", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sop }),
    }).catch(() => {});
  }
  return { sops: next, persisted };
}

export function deleteSop(sopId: string): SopDefinition[] {
  const next = getAllSops().filter((s) => s.id !== sopId);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SOPS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function setActiveSop(
  sopId: string,
  category: SopCategory
): SopDefinition[] {
  const next = getAllSops().map((s) =>
    s.category === category ? { ...s, isActive: s.id === sopId } : s
  );
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SOPS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function getActiveSopForMode(
  mode: WorkflowMode,
  storeRole: StoreRole = "dispenser",
  sopsOverride?: SopDefinition[]
): SopDefinition | null {
  const list = sopsOverride ?? getAllSops();
  const targetCategory: SopCategory =
    mode === "factory"
      ? "FACTORY"
      : storeRole === "optometrist"
      ? "STORE_OPTOMETRIST"
      : storeRole === "stylist"
      ? "STORE_STYLIST"
      : "STORE_DISPENSER";

  return (
    list.find((s) => s.category === targetCategory && s.isActive) ??
    list.find((s) => s.category === targetCategory) ??
    null
  );
}

// Legacy compatibility exports for existing components & drawer
export const FACTORY_SOP_STEPS: SopStep[] = DEFAULT_SOP_DEFINITIONS[0].steps.map(
  (n, idx) => ({
    id: n.stepId,
    code: `STEP ${String(idx + 1).padStart(2, "0")}`,
    title: n.title,
    instructionTemplate: n.instruction,
    subNote: n.subNote,
    targetPart: n.targetPart,
    toleranceSpec: n.thresholdRule?.enabled
      ? `${n.thresholdRule.metricName.toUpperCase()}: ${
          n.thresholdRule.minValid ?? "-∞"
        }–${n.thresholdRule.maxValid ?? "∞"} ${n.thresholdRule.unit}`
      : `PART: ${n.targetPart.toUpperCase()} // TOL: ±0.1MM`,
    verification: n.hardware.cameraAccess
      ? "camera"
      : n.hardware.voiceEnabled
      ? "voice"
      : "manual",
    targetSec: n.targetSec,
  })
);

export const STORE_SOP_STEPS: SopStep[] = DEFAULT_SOP_DEFINITIONS[1].steps.map(
  (n, idx) => ({
    id: n.stepId,
    code: `STEP ${String(idx + 1).padStart(2, "0")}`,
    title: n.title,
    instructionTemplate: n.instruction,
    subNote: n.subNote,
    targetPart: n.targetPart,
    toleranceSpec: `PART: ${n.targetPart.toUpperCase()} // STORE_STD`,
    verification: n.hardware.voiceEnabled ? "voice" : "manual",
    targetSec: n.targetSec,
  })
);

export const OPTOMETRIST_SOP_STEPS: SopStep[] = [
  {
    id: "opto_autorefract",
    code: "OPTO 01",
    title: "Auto-Refractometer & History",
    instructionTemplate: "CAPTURE BASELINE AUTOREFRACTION & VISUAL HISTORY",
    subNote: "Verify current eyewear power and record pupil distance (PD).",
    targetPart: "all",
    toleranceSpec: "ROLE: OPTOMETRIST // STEP: BASELINE",
    verification: "voice",
    targetSec: 30,
  },
  {
    id: "opto_subjective_rx",
    code: "OPTO 02",
    title: "Subjective Phoropter Test",
    instructionTemplate: "FINALIZE L/R SPH, CYL, AXIS & ADD POWER",
    subNote: "Confirm binocular balance and duochrome red/green clarity.",
    targetPart: "all",
    toleranceSpec: "ROLE: OPTOMETRIST // TOL: ±0.25D",
    verification: "voice",
    targetSec: 45,
  },
  {
    id: "opto_publish_rx",
    code: "OPTO 03",
    title: "Publish Rx & Handoff",
    instructionTemplate: "PUBLISH RX & HANDOFF TOKEN TO STYLIST FLOOR",
    subNote: "Tap PUBLISH RX & HANDOFF on the left panel to notify Stylist.",
    targetPart: "all",
    toleranceSpec: "ROLE: OPTOMETRIST // SYNC: BROADCAST",
    verification: "manual",
    targetSec: 15,
  },
];

export const STYLIST_SOP_STEPS: SopStep[] = [
  {
    id: "stylist_greet_token",
    code: "STYLIST 01",
    title: "Pull Customer Token",
    instructionTemplate: "SELECT CUSTOMER TOKEN & REVIEW RX CONSTRAINTS",
    subNote: "Check high-power or rimless warnings on the left match card.",
    targetPart: "all",
    toleranceSpec: "ROLE: STYLIST // STEP: INTAKE",
    verification: "voice",
    targetSec: 20,
  },
  {
    id: "stylist_shelf_pull",
    code: "STYLIST 02",
    title: "Pull Rx-Safe Frames",
    instructionTemplate: "PULL RECOMMENDED FRAMES FROM SHELF RACKS",
    subNote: "Follow Wall/Rack coordinates and present 3 Rx-compatible options.",
    targetPart: "all",
    toleranceSpec: "ROLE: STYLIST // STEP: SHELF_MATCH",
    verification: "voice",
    targetSec: 30,
  },
  {
    id: "stylist_lock_order",
    code: "STYLIST 03",
    title: "Lock Frame & Lens Upgrade",
    instructionTemplate: "LOCK SELECTED FRAME & CONFIRM LENS PACKAGE",
    subNote: "Click LOCK FRAME TO ORDER to queue for lab/dispenser.",
    targetPart: "all",
    toleranceSpec: "ROLE: STYLIST // STEP: ORDER_LOCK",
    verification: "manual",
    targetSec: 20,
  },
];

export const QUARANTINE_STEP: SopStep = {
  id: "quarantine_red_bin",
  code: "EXCEPTION",
  title: "Quarantine Red Bin",
  instructionTemplate:
    "ROUTE {{orderId}} TO QUARANTINE RED BIN // DO NOT DISPATCH",
  subNote: "Tag tray with defect slip. Supervisor alert has been transmitted.",
  targetPart: "all",
  toleranceSpec: "STATUS: QUARANTINE // ACTION: ISOLATE_TRAY",
  verification: "manual",
  targetSec: 15,
};

export function getSopSteps(
  mode: WorkflowMode,
  storeRole: StoreRole = "dispenser"
): SopStep[] {
  if (mode === "factory") return FACTORY_SOP_STEPS;
  if (storeRole === "optometrist") return OPTOMETRIST_SOP_STEPS;
  if (storeRole === "stylist") return STYLIST_SOP_STEPS;
  return STORE_SOP_STEPS;
}

export function getAllEditableSopSteps(): {
  group: string;
  step: SopStep;
}[] {
  return [
    ...FACTORY_SOP_STEPS.map((step) => ({ group: "FACTORY", step })),
    ...STORE_SOP_STEPS.map((step) => ({ group: "STORE // DISPENSER", step })),
  ];
}

function parseAbsNumber(val?: string): number {
  if (!val) return 0;
  const num = parseFloat(val.replace(/[^\d.-]/g, ""));
  return Number.isNaN(num) ? 0 : Math.abs(num);
}

/**
 * Resolves the active SopStepNode[] from Universal SOP Studio definitions,
 * applying legacy overrides, custom steps, and risk-gated precision flags.
 */
export function getEffectiveSopNodes(
  mode: WorkflowMode,
  order: OrderPayload | null,
  storeRole: StoreRole = "dispenser",
  sopConfig: DynamicSopConfig = { overrides: {}, customSteps: [] },
  activeSopDef?: SopDefinition | null
): SopStepNode[] {
  const { overrides, customSteps } = sopConfig;

  let nodes: SopStepNode[];
  if (activeSopDef && activeSopDef.steps.length > 0) {
    nodes = activeSopDef.steps.map((s) => ({ ...s }));
  } else {
    const legacy = getSopSteps(mode, storeRole);
    nodes = legacy.map((s, idx) => ({
      stepId: s.id,
      title: s.title,
      instruction: s.instructionTemplate,
      subNote: s.subNote,
      targetPart: s.targetPart,
      targetSec: s.targetSec,
      riskFlag: s.riskFlag,
      references: { images: [], docs: [] },
      hardware: {
        cameraAccess: s.verification === "camera",
        barcodeInterlock:
          s.id === "fit_left_lens" ||
          s.id === "fit_right_lens" ||
          s.id === "dispatch_bin",
        expectedBarcodeField:
          s.id === "fit_left_lens"
            ? "leftLens"
            : s.id === "fit_right_lens"
            ? "rightLens"
            : s.id === "dispatch_bin"
            ? "awb"
            : undefined,
        voiceEnabled: s.verification === "voice",
      },
      validatedBy:
        s.verification === "camera"
          ? "AI_VISION"
          : s.id === "fit_left_lens" ||
            s.id === "fit_right_lens" ||
            s.id === "dispatch_bin"
          ? "BARCODE_INTERLOCK"
          : "WORKER_MANUAL",
      onPassNextStepId:
        idx + 1 < legacy.length ? legacy[idx + 1].id : "COMPLETE_ORDER",
      onFailAction: "HOLD_FOR_SUPERVISOR",
    }));
  }

  nodes = nodes
    .filter((n) => overrides[n.stepId]?.enabled !== false)
    .map((n) => {
      const ov = overrides[n.stepId];
      if (!ov) return n;
      return {
        ...n,
        targetSec: ov.targetSec ?? n.targetSec,
        instruction: ov.instructionTemplate ?? n.instruction,
      };
    });

  // Append custom steps from legacy drawer
  const injected: SopStepNode[] = customSteps
    .filter((c) => c.mode === mode && overrides[c.id]?.enabled !== false)
    .map((c) => ({
      stepId: c.id,
      title: c.title,
      instruction: c.instructionTemplate,
      subNote: "Live Supervisor-injected SOP step.",
      targetPart: c.targetPart,
      targetSec: overrides[c.id]?.targetSec ?? c.targetSec,
      references: { images: [], docs: [] },
      hardware: {
        cameraAccess: false,
        barcodeInterlock: false,
        voiceEnabled: false,
      },
      validatedBy: "WORKER_MANUAL",
      onPassNextStepId: "COMPLETE_ORDER",
      onFailAction: "HOLD_FOR_SUPERVISOR",
    }));

  const combined = [...nodes, ...injected];
  if (!order) return combined;

  const highCyl =
    parseAbsNumber(order.rx.left.cyl) >= 2.0 ||
    parseAbsNumber(order.rx.right.cyl) >= 2.0;
  const isProgressive =
    Boolean(order.rx.left.add || order.rx.right.add) ||
    order.rxType === "PROGRESSIVE";
  const isRimless = order.frameType.toLowerCase().includes("rimless");

  if (!highCyl && !isProgressive && !isRimless) {
    return combined;
  }

  return combined.map((n) => {
    if (
      highCyl &&
      (n.stepId === "fit_left_lens" ||
        n.stepId === "fit_right_lens" ||
        n.stepId === "verify_order_rx")
    ) {
      return {
        ...n,
        riskFlag: "HIGH-PRECISION",
        targetSec: n.targetSec + 5,
        subNote: `${n.subNote ?? ""} [HIGH ASTIGMATISM: VERIFY AXIS ±1° LOCK]`.trim(),
      };
    }
    if (isRimless && n.stepId === "tighten_hinges") {
      return {
        ...n,
        riskFlag: "HIGH-PRECISION",
        subNote:
          "RIMLESS TITANIUM: Use nylon compression bushing & 0.35 N·m torque limiter.",
      };
    }
    return n;
  });
}

/**
 * Resolves {{path.to.field}} and {{frameModel}} placeholders against an OrderPayload.
 */
export function interpolateOrderTemplate(
  template: string,
  order: OrderPayload
): string {
  const withAliases = template.replace(
    /\{\{frameModel\}\}/g,
    `${order.brand} ${order.model}`
  );
  return withAliases.replace(/\{\{([\w.]+)\}\}/g, (_, path: string) => {
    const segments = path.split(".");
    let current: unknown = order;
    for (const seg of segments) {
      if (current && typeof current === "object" && seg in current) {
        current = (current as Record<string, unknown>)[seg];
      } else {
        return `{{${path}}}`;
      }
    }
    return current !== undefined && current !== null ? String(current) : "";
  });
}
