export type WorkflowMode = "factory" | "store";

export type StoreRole = "optometrist" | "stylist" | "dispenser";

export type TargetPart =
  | "left_lens"
  | "right_lens"
  | "bridge"
  | "hinges"
  | "all"
  | "none";

export type VerificationMethod = "voice" | "camera" | "manual";

export interface EyeRx {
  sph: string;
  cyl: string;
  axis: string;
  add?: string;
  coating: string;
}

export interface OrderPayload {
  orderId: string;
  brand: string;
  model: string;
  frameType: string;
  material: string;
  color: string;
  trayBin: string;
  slaTargetSec: number;
  priority?: "STANDARD" | "RUSH";
  preferredMode?: WorkflowMode;
  rxType?: string;
  expectedBarcodes: {
    leftLens: string;
    rightLens: string;
    awb: string;
  };
  dispatchBin: {
    code: string;
    carrier: string;
    cutoff?: string;
  };
  customerPhoneLast4: string;
  rx: {
    left: EyeRx;
    right: EyeRx;
    pd: string;
  };
}

export interface SopStep {
  id: string;
  code: string;
  title: string;
  instructionTemplate: string;
  subNote?: string;
  targetPart: TargetPart;
  toleranceSpec: string;
  verification: VerificationMethod;
  targetSec: number;
  riskFlag?: string;
}

export interface QcResult {
  passed: boolean;
  confidence: number;
  detectedIssues: string[];
  nextInstruction: string;
  simulated?: boolean;
}

export type StationEventType =
  | "ORDER_LOADED"
  | "STEP_COMPLETED"
  | "STEP_NOT_DONE"
  | "STEP_ROLLBACK"
  | "QC_PASS"
  | "QC_FAIL"
  | "DEFECT_FLAGGED"
  | "ERROR_PREVENTED"
  | "AI_EXCEPTION_RESOLVED"
  | "OVERRIDE_GRANTED"
  | "ORDER_ESCALATED"
  | "ORDER_HOLD_TOGGLED"
  | "SUPERVISOR_DIRECTIVE"
  | "SOP_PUBLISHED"
  | "SIGNOFF_GRANTED"
  | "WALKIN_CREATED"
  | "ORDER_COMPLETED"
  | "RX_HANDOFF"
  | "REWORK_APPROVED";

export type ErrorPreventedCategory =
  | "WRONG_LENS"
  | "WRONG_AWB"
  | "WRONG_CUSTOMER"
  | "THRESHOLD_BREACH";

export interface ErrorPreventedPayload {
  orderId: string;
  stepId: string;
  expected: string;
  scanned: string;
  category: ErrorPreventedCategory;
  timestamp: string;
}

export interface StationEvent {
  id: string;
  timestamp: string;
  stationId: string;
  mode: WorkflowMode;
  orderId: string;
  stepId: string;
  stepTitle: string;
  eventType: StationEventType;
  durationSec?: number;
  targetSec?: number;
  completedOnTime?: boolean;
  defectReason?: string;
  qcConfidence?: number;
  qcIssues?: string[];
  errorCategory?: ErrorPreventedCategory;
  expectedCode?: string;
  scannedCode?: string;
}

export interface ActiveAlert {
  id: string;
  timestamp: string;
  orderId: string;
  stationId: string;
  stepId: string;
  stepTitle: string;
  defectReason: string;
}

export interface CustomerToken {
  tokenId: string;
  customerName: string;
  timestamp: string;
  lensType: "SINGLE VISION" | "PROGRESSIVE";
  rx: OrderPayload["rx"];
  source: "optometrist" | "walk-in";
  status: "WAITING" | "IN_CONSULTATION" | "LOCKED";
  selectedFrameId?: string;
}

export interface RxHandoffEvent {
  type: "RX_HANDOFF";
  payload: CustomerToken;
}

export interface SopOverride {
  stepId: string;
  targetSec?: number;
  instructionTemplate?: string;
  enabled?: boolean;
}

export interface CustomSopStepInput {
  id: string;
  mode: WorkflowMode;
  title: string;
  instructionTemplate: string;
  targetPart: TargetPart;
  targetSec: number;
}

export interface DynamicSopConfig {
  overrides: Record<string, SopOverride>;
  customSteps: CustomSopStepInput[];
}

export interface SopOverrideEvent {
  type: "SOP_OVERRIDE";
  payload: DynamicSopConfig;
}

export interface ExceptionResolution {
  severity: "LOW" | "HIGH" | "STOP_LINE";
  actionTitle: string;
  steps: string[];
  routeToRedBin: boolean;
  supervisorNote: string;
  offlineFallback?: boolean;
}

export interface OverrideRequestPayload {
  id: string;
  orderId: string;
  stepId: string;
  stepTitle: string;
  stationId: string;
  reason: string;
  timestamp: string;
}

export interface ActiveOrderStatePayload {
  orderId: string;
  stationId: string;
  priority: "STANDARD" | "RUSH";
  onHold: boolean;
  stepTitle: string;
}

export interface StepStatusEntry {
  status: "PENDING" | "DONE" | "NOT_DONE";
  completedOnTime?: boolean;
  durationSec?: number;
  note?: string;
}

export interface TrackedOrderRecord {
  order: OrderPayload;
  mode: WorkflowMode;
  stationId: string;
  currentStepIndex: number;
  onHold: boolean;
  overallStatus: "IN_PROGRESS" | "NEEDS_REVIEW" | "COMPLETED" | "QUARANTINED";
  updatedAt: string;
  steps: { id: string; title: string; targetSec: number }[];
  stepStatuses: Record<string, StepStatusEntry>;
}

export type SupervisorNextStepAction =
  | "APPROVE_ADVANCE"
  | "SEND_BACK_TO_STEP"
  | "FORCE_DISPATCH"
  | "HOLD_ORDER";

export interface SupervisorNextStepPayload {
  orderId: string;
  action: SupervisorNextStepAction;
  targetStepId?: string;
  supervisorNote?: string;
}

export type SopCategory =
  | "FACTORY"
  | "STORE_OPTOMETRIST"
  | "STORE_STYLIST"
  | "STORE_DISPENSER"
  | "QC_AUDIT"
  | "MAINTENANCE";

export interface SopReferenceImage {
  id: string;
  label: string;
  type: "PASS_STANDARD" | "FAIL_EXAMPLE" | "DIAGRAM";
  dataUrl: string;
}

export interface SopReferenceDoc {
  id: string;
  title: string;
  contentOrUrl: string;
  docType: "NOTE" | "PDF_URL";
}

export interface ThresholdRule {
  enabled: boolean;
  metricName: string;
  unit: string;
  minValid?: number;
  maxValid?: number;
  strictCap: boolean;
}

export interface SopHardwareConfig {
  cameraAccess: boolean;
  cameraPrompt?: string;
  barcodeInterlock: boolean;
  expectedBarcodeField?: "leftLens" | "rightLens" | "awb" | "custom";
  customBarcodeValue?: string;
  voiceEnabled: boolean;
}

export type ValidatedByType =
  | "WORKER_MANUAL"
  | "BARCODE_INTERLOCK"
  | "THRESHOLD_CHECK"
  | "AI_VISION"
  | "SUPERVISOR_SIGNOFF";

export type OnFailAction =
  | "HOLD_FOR_SUPERVISOR"
  | "ROUTE_RED_BIN"
  | "JUMP_TO_STEP";

export interface SopStepNode {
  stepId: string;
  title: string;
  instruction: string;
  subNote?: string;
  targetPart: TargetPart;
  targetSec: number;
  riskFlag?: string;
  references: {
    images: SopReferenceImage[];
    docs: SopReferenceDoc[];
  };
  thresholdRule?: ThresholdRule;
  hardware: SopHardwareConfig;
  validatedBy: ValidatedByType;
  onPassNextStepId: string | "COMPLETE_ORDER";
  onFailAction: OnFailAction;
  onFailJumpStepId?: string;
}

export interface SopDefinition {
  id: string;
  name: string;
  category: SopCategory;
  standardCode: string;
  isActive: boolean;
  steps: SopStepNode[];
}

export interface SignoffRequestPayload {
  id: string;
  orderId: string;
  stepId: string;
  stepTitle: string;
  stationId: string;
  timestamp: string;
}

export const STATION_IDS = [
  "BHIWADI-STN-01",
  "BHIWADI-STN-04",
  "BHIWADI-STN-07",
  "STORE-BLR-12",
] as const;

export type StationId = (typeof STATION_IDS)[number];

export type StationStatus =
  | "ACTIVE"
  | "BLOCKED"
  | "AWAITING_SIGNOFF"
  | "IDLE";

export interface StationHealthPayload {
  stationId: string;
  status: StationStatus;
  orderId?: string;
  stepTitle?: string;
  mode: WorkflowMode;
  updatedAt: string;
}

export interface ReworkApprovalEvent {
  type: "REWORK_APPROVED";
  payload: {
    alertId: string;
    orderId: string;
    stationId: string;
    approvedAt: string;
  };
}
