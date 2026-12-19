export type Locale = "en" | "hi";

export interface HudCopy {
  standbyHeadline: string;
  standbySubNote: string;
  notDoneBtn: string;
  markDoneBtn: string;
  confirmDispatchBtn: string;
  completeHandoverBtn: string;
  confirmQuarantineBtn: string;
  requestSignoffBtn: string;
  awaitingSignoffBtn: string;
  holdTitle: string;
  holdSub: string;
  packetVerifyTitle: string;
  scanRequired: string;
  verified: string;
  thresholdTitle: string;
  measureRequired: string;
  withinSpec: string;
  outOfSpec: string;
  qcLockedNotice: string;
  voiceHint: string;
}

const EN_COPY: HudCopy = {
  standbyHeadline: "SCAN TRAY QR TO INITIALIZE WORKFLOW",
  standbySubNote:
    "Place eyewear tray under overhead scanner or select a demo order on the left.",
  notDoneBtn: "NOT DONE [N]",
  markDoneBtn: "MARK DONE [SPACE]",
  confirmDispatchBtn: "CONFIRM DISPATCH [SPACE]",
  completeHandoverBtn: "COMPLETE HANDOVER [SPACE]",
  confirmQuarantineBtn: "CONFIRM QUARANTINE [SPACE]",
  requestSignoffBtn: "REQUEST SUPERVISOR SIGN-OFF",
  awaitingSignoffBtn: "AWAITING SUPERVISOR SIGN-OFF...",
  holdTitle: "ORDER ON HOLD — AWAITING SUPERVISOR",
  holdSub:
    "Use the Supervisor Control Tower to Approve & Advance, Send Back to a Step, or Force Dispatch.",
  packetVerifyTitle: "PACKET VERIFICATION INTERLOCK",
  scanRequired: "SCAN REQUIRED",
  verified: "VERIFIED",
  thresholdTitle: "STANDARD & THRESHOLD CHECK",
  measureRequired: "MEASURE REQUIRED",
  withinSpec: "WITHIN SPEC",
  outOfSpec: "OUT OF SPEC",
  qcLockedNotice:
    'QC INTERLOCK: [SPACE] & "DONE" LOCKED UNTIL VISION QC PASSES',
  voiceHint:
    'VOICE: "NEXT" • "BACK" • "VERIFY" • "DEFECT" • "HELP" • "REPEAT" // KEYS: [SPACE] [N] [BACKSPACE]',
};

const HI_COPY: HudCopy = {
  standbyHeadline: "वर्कफ़्लो शुरू करने के लिए ट्रे QR स्कैन करें",
  standbySubNote:
    "चश्मे की ट्रे को स्कैनर के नीचे रखें या बाईं ओर से डेमो ऑर्डर चुनें।",
  notDoneBtn: "अधूरा / खराबी [N]",
  markDoneBtn: "हो गया / आगे [SPACE]",
  confirmDispatchBtn: "डिस्पैच कन्फ़र्म करें [SPACE]",
  completeHandoverBtn: "हैंडओवर पूरा करें [SPACE]",
  confirmQuarantineBtn: "रेड बिन क्वारंटाइन [SPACE]",
  requestSignoffBtn: "सुपरवाइज़र साइन-ऑफ़ मांगें",
  awaitingSignoffBtn: "सुपरवाइज़र मंज़ूरी का इंतज़ार...",
  holdTitle: "ऑर्डर होल्ड पर है — सुपरवाइज़र निर्देश",
  holdSub:
    "आगे बढ़ने या स्टेप रीवर्क के लिए Supervisor Control Tower से मंज़ूरी लें।",
  packetVerifyTitle: "पैकेट बारकोड जांच (POKA-YOKE)",
  scanRequired: "स्कैन ज़रूरी है",
  verified: "सही पैकेट (VERIFIED)",
  thresholdTitle: "मानक और टॉलरेंस जांच",
  measureRequired: "माप दर्ज करें",
  withinSpec: "मानक के अंदर",
  outOfSpec: "सीमा से बाहर",
  qcLockedNotice:
    'QC लॉक: Vision QC पास होने तक [SPACE] और "HO GAYA" बंद है',
  voiceHint:
    'आवाज़ कमांड: "HO GAYA" / "AAGE" • "KHARAAB" / "GALAT" • "MADAD" • "VERIFY"',
};

export function getHudCopy(locale: Locale): HudCopy {
  return locale === "hi" ? HI_COPY : EN_COPY;
}

const HI_STEP_INSTRUCTIONS: Record<
  string,
  { instruction: string; subNote?: string }
> = {
  fit_left_lens: {
    instruction: "बायां लेंस (LEFT LENS) फिट करें: {{rx.left.sph}} SPH | {{rx.left.coating}}",
    subNote: "पहले नाक वाले हिस्से (nasal groove) में बेवल बैठाएं, फिर बाहरी रिम लॉक करें।",
  },
  fit_right_lens: {
    instruction: "दायां लेंस (RIGHT LENS) फिट करें: {{rx.right.sph}} SPH | {{rx.right.coating}}",
    subNote: "लेंस बैठाने से पहले {{rx.right.axis}} AXIS निशान की जांच करें।",
  },
  tighten_hinges: {
    instruction: "दोनों टेम्पल हिंज (HINGES) टाइट करें // {{frameType}}",
    subNote: "कैलिब्रेटेड माइक्रो-ड्राइवर से 0.40–0.60 Nm टॉर्क दें और 90° फोल्ड जांचें।",
  },
  vision_qc: {
    instruction: "AI VISION QC जांच चलाएं // {{orderId}}",
    subNote: "फ्रेम को ब्रैकेट के अंदर रखें और 'VERIFY' बोलें या Capture दबाएं।",
  },
  dispatch_bin: {
    instruction: "{{trayBin}} में डिस्पैच करें // {{brand}}",
    subNote: "माइक्रोफाइबर स्लीव लगाकर ट्रे को आउटबाउंड कन्वेयर पर रखें।",
  },
  verify_order_rx: {
    instruction: "RX जांचें: L {{rx.left.sph}} / R {{rx.right.sph}} | PD {{rx.pd}}",
    subNote: "लेंसोमीटर प्रिंटआउट को {{orderId}} ट्रे स्लिप से मिलाएं।",
  },
  nose_pad_adjust: {
    instruction: "नोज़ ब्रिज और पैड सेट करें // {{frameType}}",
    subNote: "12° पैंटोस्कोपिक टिल्ट और दोनों नोज़ पैड का संतुलन बराबर रखें।",
  },
  temple_fit_check: {
    instruction: "टेम्पल टेंशन और कान का मोड़ जांचें // {{model}}",
    subNote: "साइड दबाव न हो और फ्रेम बेंच पर चारों पॉइंट्स पर सीधा टिके।",
  },
  customer_handover: {
    instruction: "ग्राहक को हैंडओवर करें {{orderId}} // {{brand}} {{model}}",
    subNote: "हार्ड केस, माइक्रोफाइबर क्लॉथ और 1-साल वारंटी कार्ड साथ दें।",
  },
  quarantine_red_bin: {
    instruction: "{{orderId}} को QUARANTINE RED BIN में डालें // डिस्पैच न करें",
    subNote: "ट्रे पर डिफेक्ट स्लिप लगाएं। सुपरवाइज़र अलर्ट भेज दिया गया है।",
  },
};

export function getLocalizedStepText(
  locale: Locale,
  stepId: string,
  fallbackInstruction: string,
  fallbackSubNote?: string
): { instruction: string; subNote?: string } {
  if (locale === "hi" && HI_STEP_INSTRUCTIONS[stepId]) {
    return HI_STEP_INSTRUCTIONS[stepId];
  }
  return {
    instruction: fallbackInstruction,
    subNote: fallbackSubNote,
  };
}
