"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Copy,
  Plus,
  Trash2,
  Check,
  Upload,
} from "lucide-react";
import {
  OnFailAction,
  SopCategory,
  SopDefinition,
  SopReferenceDoc,
  SopReferenceImage,
  SopStepNode,
  TargetPart,
  ValidatedByType,
} from "@/types/workflow";
import {
  DEFAULT_SOP_DEFINITIONS,
  deleteSop,
  getAllSops,
  saveSop,
} from "@/data/sops";
import {
  STATION_ID,
  appendStoredEvent,
  broadcastFloorMessage,
} from "@/lib/broadcast";

const VARIABLE_CHIPS = [
  "{{orderId}}",
  "{{frameModel}}",
  "{{rx.left.sph}}",
  "{{rx.right.sph}}",
] as const;

const CATEGORIES: SopCategory[] = [
  "FACTORY",
  "STORE_OPTOMETRIST",
  "STORE_STYLIST",
  "STORE_DISPENSER",
  "QC_AUDIT",
  "MAINTENANCE",
];

function createBlankStep(index: number): SopStepNode {
  return {
    stepId: `step_${Date.now()}_${index}`,
    title: `New Step ${index + 1}`,
    instruction: "EXECUTE OPERATION FOR {{orderId}} // {{frameModel}}",
    subNote: "Follow standard optical handling tolerances.",
    targetPart: "all",
    targetSec: 20,
    references: { images: [], docs: [] },
    hardware: {
      cameraAccess: false,
      barcodeInterlock: false,
      voiceEnabled: true,
    },
    validatedBy: "WORKER_MANUAL",
    onPassNextStepId: "COMPLETE_ORDER",
    onFailAction: "HOLD_FOR_SUPERVISOR",
  };
}

export default function SopBuilderPage() {
  const [sops, setSops] = useState<SopDefinition[]>(DEFAULT_SOP_DEFINITIONS);
  const [selectedSopId, setSelectedSopId] = useState<string>(
    DEFAULT_SOP_DEFINITIONS[0].id
  );
  const [selectedStepId, setSelectedStepId] = useState<string>(
    DEFAULT_SOP_DEFINITIONS[0].steps[0].stepId
  );
  const [publishBanner, setPublishBanner] = useState<string | null>(null);

  // Reference upload & doc form states
  const [uploadTag, setUploadTag] =
    useState<SopReferenceImage["type"]>("PASS_STANDARD");
  const [docTitle, setDocTitle] = useState("");
  const [docContent, setDocContent] = useState("");

  useEffect(() => {
    const loaded = getAllSops();
    setSops(loaded);
    if (loaded.length > 0) {
      setSelectedSopId(loaded[0].id);
      if (loaded[0].steps.length > 0) {
        setSelectedStepId(loaded[0].steps[0].stepId);
      }
    }
  }, []);

  const selectedSop =
    sops.find((s) => s.id === selectedSopId) ?? sops[0] ?? null;
  const selectedStep =
    selectedSop?.steps.find((st) => st.stepId === selectedStepId) ??
    selectedSop?.steps[0] ??
    null;

  const updateSelectedSop = (updater: (sop: SopDefinition) => SopDefinition) => {
    if (!selectedSop) return;
    const updated = updater(selectedSop);
    setSops((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const updateSelectedStep = (updater: (step: SopStepNode) => SopStepNode) => {
    if (!selectedSop || !selectedStep) return;
    updateSelectedSop((sop) => ({
      ...sop,
      steps: sop.steps.map((st) =>
        st.stepId === selectedStep.stepId ? updater(st) : st
      ),
    }));
  };

  const handleNewSop = () => {
    const firstStep = createBlankStep(0);
    const newSop: SopDefinition = {
      id: `sop-${Date.now()}`,
      name: "Untitled Custom SOP",
      category: "FACTORY",
      standardCode: "LK-STD-CUSTOM",
      isActive: false,
      steps: [firstStep],
    };
    const next = saveSop(newSop);
    setSops(next);
    setSelectedSopId(newSop.id);
    setSelectedStepId(firstStep.stepId);
    setPublishBanner(null);
  };

  const handleDuplicateSop = () => {
    if (!selectedSop) return;
    const copy: SopDefinition = {
      ...selectedSop,
      id: `sop-${Date.now()}`,
      name: `${selectedSop.name} (COPY)`,
      isActive: false,
      steps: selectedSop.steps.map((s) => ({
        ...s,
        references: {
          images: [...s.references.images],
          docs: [...s.references.docs],
        },
        hardware: { ...s.hardware },
        thresholdRule: s.thresholdRule ? { ...s.thresholdRule } : undefined,
      })),
    };
    const next = saveSop(copy);
    setSops(next);
    setSelectedSopId(copy.id);
    if (copy.steps[0]) setSelectedStepId(copy.steps[0].stepId);
  };

  const handleDeleteSop = (id: string) => {
    if (sops.length <= 1) return;
    const next = deleteSop(id);
    setSops(next);
    if (selectedSopId === id && next[0]) {
      setSelectedSopId(next[0].id);
      setSelectedStepId(next[0].steps[0]?.stepId ?? "");
    }
  };

  const handleAddStep = () => {
    if (!selectedSop) return;
    const newStep = createBlankStep(selectedSop.steps.length);
    updateSelectedSop((sop) => ({
      ...sop,
      steps: [...sop.steps, newStep],
    }));
    setSelectedStepId(newStep.stepId);
  };

  const handleMoveStep = (index: number, direction: -1 | 1) => {
    if (!selectedSop) return;
    const target = index + direction;
    if (target < 0 || target >= selectedSop.steps.length) return;
    const reordered = [...selectedSop.steps];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    updateSelectedSop((sop) => ({ ...sop, steps: reordered }));
  };

  const handleDeleteStep = (stepId: string) => {
    if (!selectedSop || selectedSop.steps.length <= 1) return;
    const remaining = selectedSop.steps.filter((s) => s.stepId !== stepId);
    updateSelectedSop((sop) => ({ ...sop, steps: remaining }));
    if (selectedStepId === stepId && remaining[0]) {
      setSelectedStepId(remaining[0].stepId);
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedStep) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) return;
      const newImg: SopReferenceImage = {
        id: `img-${Date.now()}`,
        label: file.name,
        type: uploadTag,
        dataUrl,
      };
      updateSelectedStep((st) => ({
        ...st,
        references: {
          ...st.references,
          images: [...st.references.images, newImg],
        },
      }));
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleAddDoc = (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim() || !docContent.trim()) return;
    const newDoc: SopReferenceDoc = {
      id: `doc-${Date.now()}`,
      title: docTitle.trim(),
      contentOrUrl: docContent.trim(),
      docType: docContent.trim().startsWith("http") ? "PDF_URL" : "NOTE",
    };
    updateSelectedStep((st) => ({
      ...st,
      references: {
        ...st.references,
        docs: [...st.references.docs, newDoc],
      },
    }));
    setDocTitle("");
    setDocContent("");
  };

  const handlePublishAndActivate = () => {
    if (!selectedSop) return;
    const activated: SopDefinition = { ...selectedSop, isActive: true };
    const nextList = saveSop(activated);
    setSops(nextList);

    const ev = {
      id: `sop-pub-${Date.now()}`,
      timestamp: new Date().toISOString(),
      stationId: STATION_ID,
      mode: activated.category === "FACTORY" ? ("factory" as const) : ("store" as const),
      orderId: activated.standardCode,
      stepId: activated.id,
      stepTitle: activated.name,
      eventType: "SOP_PUBLISHED" as const,
      defectReason: `ACTIVATED ${activated.category} (${activated.steps.length} STEPS)`,
    };
    appendStoredEvent(ev);
    broadcastFloorMessage({ type: "STATION_EVENT", payload: ev });
    broadcastFloorMessage({ type: "SOP_PUBLISHED", payload: activated });
    setPublishBanner(`PUBLISHED & ACTIVATED "${activated.name.toUpperCase()}" ON FLOOR HUD`);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0A0A0A] text-[#F5F5F5]">
      {/* TOP BAR (48px) */}
      <header className="h-[48px] shrink-0 border-b border-[#262626] bg-[#111111] px-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#F5F5F5]">
            LENSKART FLOOR-OS // UNIVERSAL SOP STUDIO
          </span>
          {publishBanner && (
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#00E676]">
              {publishBanner}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/supervisor"
            className="flex items-center gap-1.5 px-3 py-1 border border-[#262626] bg-[#0A0A0A] font-mono text-[11px] uppercase tracking-[0.15em] text-[#F5F5F5] hover:border-[#F5F5F5]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>CONTROL TOWER</span>
          </Link>
          <Link
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1 border border-[#00E676] bg-[#0A0A0A] font-mono text-[11px] uppercase tracking-[0.15em] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A]"
          >
            OPEN FLOOR HUD
          </Link>
        </div>
      </header>

      {/* 3-COLUMN STUDIO WORKSPACE */}
      <div className="flex-1 flex min-h-0">
        {/* LEFT COLUMN (~25%): SOP Library & Step Stack */}
        <aside className="w-[25%] h-full border-r border-[#262626] bg-[#0A0A0A] flex flex-col min-w-0">
          {/* SOP Library Header */}
          <div className="p-3 border-b border-[#262626] bg-[#111111] space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
              SOP LIBRARY ({sops.length})
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleNewSop}
                className="flex items-center justify-center gap-1 py-1.5 border border-[#00E676] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>NEW SOP</span>
              </button>
              <button
                type="button"
                onClick={handleDuplicateSop}
                className="flex items-center justify-center gap-1 py-1.5 border border-[#262626] text-[#F5F5F5] hover:border-[#F5F5F5] font-mono text-[10px] uppercase tracking-[0.12em] cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>DUPLICATE</span>
              </button>
            </div>
          </div>

          {/* SOP List */}
          <div className="max-h-[34%] overflow-y-auto border-b border-[#262626] divide-y divide-[#262626]">
            {sops.map((sop) => {
              const isSelected = sop.id === selectedSop?.id;
              return (
                <div
                  key={sop.id}
                  onClick={() => {
                    setSelectedSopId(sop.id);
                    if (sop.steps[0]) setSelectedStepId(sop.steps[0].stepId);
                  }}
                  className={`p-3 cursor-pointer transition-colors ${
                    isSelected ? "bg-[#161616] border-l-2 border-l-[#00E676]" : "hover:bg-[#111111]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#F5F5F5] truncate">
                      {sop.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {sop.isActive && (
                        <span className="px-1.5 py-0.5 bg-[#00E676] text-[#0A0A0A] font-mono text-[9px] font-bold">
                          ACTIVE
                        </span>
                      )}
                      {sops.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteSop(sop.id);
                          }}
                          className="p-0.5 text-[#737373] hover:text-[#FF3B30] cursor-pointer"
                          aria-label="Delete SOP"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="font-mono text-[10px] text-[#737373] uppercase mt-1">
                    {sop.category} // {sop.standardCode}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Step Stack */}
          <div className="p-3 border-b border-[#262626] bg-[#111111] flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
              STEP STACK ({selectedSop?.steps.length ?? 0})
            </span>
            <button
              type="button"
              onClick={handleAddStep}
              className="flex items-center gap-1 px-2 py-1 border border-[#00E676] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] font-mono text-[10px] font-bold uppercase cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>ADD STEP</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#262626]">
            {selectedSop?.steps.map((step, idx) => {
              const isStepSelected = step.stepId === selectedStep?.stepId;
              return (
                <div
                  key={step.stepId}
                  onClick={() => setSelectedStepId(step.stepId)}
                  className={`p-3 cursor-pointer ${
                    isStepSelected ? "bg-[#161616] border-l-2 border-l-[#00E676]" : "hover:bg-[#111111]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#F5F5F5] truncate">
                      {String(idx + 1).padStart(2, "0")}. {step.title}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveStep(idx, -1);
                        }}
                        className="p-0.5 text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveStep(idx, 1);
                        }}
                        className="p-0.5 text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteStep(step.stepId);
                        }}
                        className="p-0.5 text-[#737373] hover:text-[#FF3B30] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Capability Badges */}
                  <div className="flex flex-wrap gap-1 mt-1.5 font-mono text-[9px]">
                    {step.hardware.cameraAccess && (
                      <span className="px-1 border border-[#00E676] text-[#00E676]">
                        [CAM]
                      </span>
                    )}
                    {step.hardware.barcodeInterlock && (
                      <span className="px-1 border border-[#FFB300] text-[#FFB300]">
                        [SCAN]
                      </span>
                    )}
                    {step.thresholdRule?.enabled && (
                      <span className="px-1 border border-[#00E676] text-[#00E676]">
                        [THR]
                      </span>
                    )}
                    {(step.references.images.length > 0 ||
                      step.references.docs.length > 0) && (
                      <span className="px-1 border border-[#737373] text-[#F5F5F5]">
                        [DOC]
                      </span>
                    )}
                    {step.validatedBy === "SUPERVISOR_SIGNOFF" && (
                      <span className="px-1 border border-[#FF3B30] text-[#FF3B30]">
                        [SUP]
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* CENTER COLUMN (~45%): Step Configurator */}
        <section className="w-[45%] h-full border-r border-[#262626] bg-[#0A0A0A] overflow-y-auto p-5 space-y-5">
          {selectedSop && (
            <div className="border border-[#262626] bg-[#111111] p-4 space-y-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
                SOP METADATA
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={selectedSop.name}
                  onChange={(e) =>
                    updateSelectedSop((s) => ({ ...s, name: e.target.value }))
                  }
                  placeholder="SOP Name"
                  className="bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
                />
                <select
                  value={selectedSop.category}
                  onChange={(e) =>
                    updateSelectedSop((s) => ({
                      ...s,
                      category: e.target.value as SopCategory,
                    }))
                  }
                  className="bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5] focus:outline-none"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat} className="bg-[#111111]">
                      {cat}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={selectedSop.standardCode}
                  onChange={(e) =>
                    updateSelectedSop((s) => ({
                      ...s,
                      standardCode: e.target.value,
                    }))
                  }
                  placeholder="ISO Standard Code"
                  className="bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
                />
              </div>
            </div>
          )}

          {selectedStep && (
            <>
              {/* Basic & Template */}
              <div className="border border-[#262626] bg-[#111111] p-4 space-y-3">
                <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#00E676] font-bold">
                  1. BASIC &amp; INSTRUCTION TEMPLATE
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="col-span-2">
                    <label className="block font-mono text-[10px] text-[#737373] mb-1">
                      STEP TITLE
                    </label>
                    <input
                      type="text"
                      value={selectedStep.title}
                      onChange={(e) =>
                        updateSelectedStep((st) => ({
                          ...st,
                          title: e.target.value,
                        }))
                      }
                      className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] text-[#737373] mb-1">
                      SILENT TARGET (SEC)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={300}
                      value={selectedStep.targetSec}
                      onChange={(e) =>
                        updateSelectedStep((st) => ({
                          ...st,
                          targetSec: Math.max(5, Number(e.target.value) || 15),
                        }))
                      }
                      className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#F5F5F5] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-mono text-[10px] text-[#737373]">
                      INSTRUCTION HEADLINE
                    </label>
                    <div className="flex gap-1">
                      {VARIABLE_CHIPS.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() =>
                            updateSelectedStep((st) => ({
                              ...st,
                              instruction: `${st.instruction} ${chip}`.trim(),
                            }))
                          }
                          className="px-1.5 py-0.5 border border-[#262626] bg-[#0A0A0A] font-mono text-[9px] text-[#00E676] hover:border-[#00E676] cursor-pointer"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={selectedStep.instruction}
                    onChange={(e) =>
                      updateSelectedStep((st) => ({
                        ...st,
                        instruction: e.target.value,
                      }))
                    }
                    className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[10px] text-[#737373] mb-1">
                    CAD TARGET PART
                  </label>
                  <select
                    value={selectedStep.targetPart}
                    onChange={(e) =>
                      updateSelectedStep((st) => ({
                        ...st,
                        targetPart: e.target.value as TargetPart,
                      }))
                    }
                    className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs uppercase text-[#F5F5F5] focus:outline-none"
                  >
                    <option value="left_lens">left_lens</option>
                    <option value="right_lens">right_lens</option>
                    <option value="bridge">bridge</option>
                    <option value="hinges">hinges</option>
                    <option value="all">all</option>
                    <option value="none">none</option>
                  </select>
                </div>
              </div>

              {/* Hardware Access Toggles */}
              <div className="border border-[#262626] bg-[#111111] p-4 space-y-3">
                <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#00E676] font-bold">
                  2. HARDWARE ACCESS TOGGLES
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedStep((st) => ({
                        ...st,
                        hardware: {
                          ...st.hardware,
                          cameraAccess: !st.hardware.cameraAccess,
                        },
                      }))
                    }
                    className={`py-2 px-2 border font-mono text-[10px] font-bold uppercase cursor-pointer ${
                      selectedStep.hardware.cameraAccess
                        ? "border-[#00E676] bg-[#00E676] text-[#0A0A0A]"
                        : "border-[#262626] bg-[#0A0A0A] text-[#737373]"
                    }`}
                  >
                    CAMERA ACCESS
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedStep((st) => ({
                        ...st,
                        hardware: {
                          ...st.hardware,
                          barcodeInterlock: !st.hardware.barcodeInterlock,
                        },
                      }))
                    }
                    className={`py-2 px-2 border font-mono text-[10px] font-bold uppercase cursor-pointer ${
                      selectedStep.hardware.barcodeInterlock
                        ? "border-[#FFB300] bg-[#FFB300] text-[#0A0A0A]"
                        : "border-[#262626] bg-[#0A0A0A] text-[#737373]"
                    }`}
                  >
                    BARCODE INTERLOCK
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedStep((st) => ({
                        ...st,
                        hardware: {
                          ...st.hardware,
                          voiceEnabled: !st.hardware.voiceEnabled,
                        },
                      }))
                    }
                    className={`py-2 px-2 border font-mono text-[10px] font-bold uppercase cursor-pointer ${
                      selectedStep.hardware.voiceEnabled
                        ? "border-[#F5F5F5] bg-[#F5F5F5] text-[#0A0A0A]"
                        : "border-[#262626] bg-[#0A0A0A] text-[#737373]"
                    }`}
                  >
                    VOICE COMMANDS
                  </button>
                </div>

                {selectedStep.hardware.cameraAccess && (
                  <div>
                    <label className="block font-mono text-[10px] text-[#737373] mb-1">
                      CUSTOM GEMINI VISION PROMPT
                    </label>
                    <input
                      type="text"
                      value={selectedStep.hardware.cameraPrompt ?? ""}
                      onChange={(e) =>
                        updateSelectedStep((st) => ({
                          ...st,
                          hardware: {
                            ...st.hardware,
                            cameraPrompt: e.target.value,
                          },
                        }))
                      }
                      placeholder="Inspect lens bevel seating and surface alignment..."
                      className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
                    />
                  </div>
                )}

                {selectedStep.hardware.barcodeInterlock && (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={selectedStep.hardware.expectedBarcodeField ?? "leftLens"}
                      onChange={(e) =>
                        updateSelectedStep((st) => ({
                          ...st,
                          hardware: {
                            ...st.hardware,
                            expectedBarcodeField: e.target.value as
                              | "leftLens"
                              | "rightLens"
                              | "awb"
                              | "custom",
                          },
                        }))
                      }
                      className="bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5]"
                    >
                      <option value="leftLens">leftLens</option>
                      <option value="rightLens">rightLens</option>
                      <option value="awb">awb</option>
                      <option value="custom">custom</option>
                    </select>
                    {selectedStep.hardware.expectedBarcodeField === "custom" && (
                      <input
                        type="text"
                        value={selectedStep.hardware.customBarcodeValue ?? ""}
                        onChange={(e) =>
                          updateSelectedStep((st) => ({
                            ...st,
                            hardware: {
                              ...st.hardware,
                              customBarcodeValue: e.target.value,
                            },
                          }))
                        }
                        placeholder="EXPECTED CODE"
                        className="bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs uppercase text-[#F5F5F5]"
                      />
                    )}
                  </div>
                )}
              </div>

              {/* Threshold & Tolerance Limits */}
              <div className="border border-[#262626] bg-[#111111] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#00E676] font-bold">
                    3. THRESHOLD &amp; TOLERANCE LIMITS
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedStep((st) => ({
                        ...st,
                        thresholdRule: {
                          enabled: !(st.thresholdRule?.enabled ?? false),
                          metricName:
                            st.thresholdRule?.metricName ?? "Hinge Screw Torque",
                          unit: st.thresholdRule?.unit ?? "Nm",
                          minValid: st.thresholdRule?.minValid ?? 0.4,
                          maxValid: st.thresholdRule?.maxValid ?? 0.6,
                          strictCap: st.thresholdRule?.strictCap ?? true,
                        },
                      }))
                    }
                    className={`px-2.5 py-1 border font-mono text-[10px] font-bold uppercase cursor-pointer ${
                      selectedStep.thresholdRule?.enabled
                        ? "border-[#00E676] bg-[#00E676] text-[#0A0A0A]"
                        : "border-[#262626] bg-[#0A0A0A] text-[#737373]"
                    }`}
                  >
                    {selectedStep.thresholdRule?.enabled
                      ? "THRESHOLD: ON"
                      : "ENABLE THRESHOLD VERIFICATION"}
                  </button>
                </div>

                {selectedStep.thresholdRule?.enabled && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-mono text-[10px] text-[#737373] mb-1">
                          METRIC NAME
                        </label>
                        <input
                          type="text"
                          value={selectedStep.thresholdRule.metricName}
                          onChange={(e) =>
                            updateSelectedStep((st) => ({
                              ...st,
                              thresholdRule: {
                                ...st.thresholdRule!,
                                metricName: e.target.value,
                              },
                            }))
                          }
                          className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5]"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] text-[#737373] mb-1">
                          UNIT
                        </label>
                        <input
                          type="text"
                          value={selectedStep.thresholdRule.unit}
                          onChange={(e) =>
                            updateSelectedStep((st) => ({
                              ...st,
                              thresholdRule: {
                                ...st.thresholdRule!,
                                unit: e.target.value,
                              },
                            }))
                          }
                          className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-mono text-[10px] text-[#737373] mb-1">
                          MIN VALID (FLOOR)
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={selectedStep.thresholdRule.minValid ?? ""}
                          onChange={(e) =>
                            updateSelectedStep((st) => ({
                              ...st,
                              thresholdRule: {
                                ...st.thresholdRule!,
                                minValid:
                                  e.target.value === ""
                                    ? undefined
                                    : Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#F5F5F5]"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] text-[#737373] mb-1">
                          MAX VALID (CAP)
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={selectedStep.thresholdRule.maxValid ?? ""}
                          onChange={(e) =>
                            updateSelectedStep((st) => ({
                              ...st,
                              thresholdRule: {
                                ...st.thresholdRule!,
                                maxValid:
                                  e.target.value === ""
                                    ? undefined
                                    : Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#F5F5F5]"
                        />
                      </div>
                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedStep((st) => ({
                              ...st,
                              thresholdRule: {
                                ...st.thresholdRule!,
                                strictCap: !st.thresholdRule!.strictCap,
                              },
                            }))
                          }
                          className={`w-full py-1.5 border font-mono text-[10px] font-bold uppercase cursor-pointer ${
                            selectedStep.thresholdRule.strictCap
                              ? "border-[#FF3B30] text-[#FF3B30]"
                              : "border-[#262626] text-[#737373]"
                          }`}
                        >
                          {selectedStep.thresholdRule.strictCap
                            ? "STRICT HARD-LOCK"
                            : "SOFT WARN"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Reference Docs & Visual Standards */}
              <div className="border border-[#262626] bg-[#111111] p-4 space-y-3">
                <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#00E676] font-bold">
                  4. REFERENCE DOCS &amp; VISUAL STANDARDS
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={uploadTag}
                    onChange={(e) =>
                      setUploadTag(e.target.value as SopReferenceImage["type"])
                    }
                    className="bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-[11px] text-[#F5F5F5]"
                  >
                    <option value="PASS_STANDARD">PASS STANDARD</option>
                    <option value="FAIL_EXAMPLE">FAIL EXAMPLE</option>
                    <option value="DIAGRAM">DIAGRAM</option>
                  </select>

                  <label className="flex items-center gap-1.5 px-3 py-1.5 border border-[#00E676] bg-[#0A0A0A] text-[#00E676] font-mono text-[11px] uppercase cursor-pointer hover:bg-[#00E676] hover:text-[#0A0A0A]">
                    <Upload className="w-3.5 h-3.5" />
                    <span>UPLOAD IMAGE</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {selectedStep.references.images.length > 0 && (
                  <div className="grid grid-cols-3 gap-2">
                    {selectedStep.references.images.map((img) => (
                      <div
                        key={img.id}
                        className="border border-[#262626] bg-[#0A0A0A] p-1.5 space-y-1"
                      >
                        <img
                          src={img.dataUrl}
                          alt={img.label}
                          className="w-full h-16 object-cover border border-[#262626]"
                        />
                        <div className="flex items-center justify-between font-mono text-[9px]">
                          <span
                            className={
                              img.type === "FAIL_EXAMPLE"
                                ? "text-[#FF3B30]"
                                : "text-[#00E676]"
                            }
                          >
                            {img.type}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedStep((st) => ({
                                ...st,
                                references: {
                                  ...st.references,
                                  images: st.references.images.filter(
                                    (i) => i.id !== img.id
                                  ),
                                },
                              }))
                            }
                            className="text-[#737373] hover:text-[#FF3B30] cursor-pointer"
                          >
                            DEL
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handleAddDoc} className="space-y-2 pt-2 border-t border-[#262626]">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={docTitle}
                      onChange={(e) => setDocTitle(e.target.value)}
                      placeholder="DOC TITLE"
                      className="bg-[#0A0A0A] border border-[#262626] px-2 py-1.5 font-mono text-[11px] text-[#F5F5F5]"
                    />
                    <input
                      type="text"
                      value={docContent}
                      onChange={(e) => setDocContent(e.target.value)}
                      placeholder="SPEC NOTE OR PDF URL"
                      className="col-span-2 bg-[#0A0A0A] border border-[#262626] px-2 py-1.5 font-mono text-[11px] text-[#F5F5F5]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-3 py-1 border border-[#262626] bg-[#0A0A0A] font-mono text-[10px] uppercase text-[#F5F5F5] hover:border-[#00E676] cursor-pointer"
                  >
                    + ADD REFERENCE DOC
                  </button>
                </form>

                {selectedStep.references.docs.length > 0 && (
                  <div className="space-y-1">
                    {selectedStep.references.docs.map((d) => (
                      <div
                        key={d.id}
                        className="border border-[#262626] bg-[#0A0A0A] px-2.5 py-1.5 flex items-center justify-between font-mono text-[10px]"
                      >
                        <span className="text-[#F5F5F5] truncate">
                          {d.title} — {d.contentOrUrl}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedStep((st) => ({
                              ...st,
                              references: {
                                ...st.references,
                                docs: st.references.docs.filter(
                                  (x) => x.id !== d.id
                                ),
                              },
                            }))
                          }
                          className="text-[#737373] hover:text-[#FF3B30] ml-2 cursor-pointer"
                        >
                          DEL
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Validated By & Branching */}
              <div className="border border-[#262626] bg-[#111111] p-4 space-y-3">
                <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#00E676] font-bold">
                  5. VALIDATED BY &amp; BRANCHING
                </div>

                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      { id: "WORKER_MANUAL", label: "WORKER" },
                      { id: "BARCODE_INTERLOCK", label: "BARCODE" },
                      { id: "THRESHOLD_CHECK", label: "THRESHOLD" },
                      { id: "AI_VISION", label: "AI VISION" },
                      { id: "SUPERVISOR_SIGNOFF", label: "SUPERVISOR" },
                    ] as { id: ValidatedByType; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        updateSelectedStep((st) => ({
                          ...st,
                          validatedBy: opt.id,
                        }))
                      }
                      className={`py-2 px-1 border font-mono text-[9px] font-bold uppercase cursor-pointer ${
                        selectedStep.validatedBy === opt.id
                          ? "border-[#00E676] bg-[#00E676] text-[#0A0A0A]"
                          : "border-[#262626] bg-[#0A0A0A] text-[#737373]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-mono text-[10px] text-[#737373] mb-1">
                      ON PASS -&gt;
                    </label>
                    <select
                      value={selectedStep.onPassNextStepId}
                      onChange={(e) =>
                        updateSelectedStep((st) => ({
                          ...st,
                          onPassNextStepId: e.target.value,
                        }))
                      }
                      className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5]"
                    >
                      <option value="COMPLETE_ORDER">COMPLETE ORDER</option>
                      {selectedSop?.steps.map((s) => (
                        <option key={s.stepId} value={s.stepId}>
                          STEP: {s.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-mono text-[10px] text-[#737373] mb-1">
                      ON FAIL -&gt;
                    </label>
                    <select
                      value={selectedStep.onFailAction}
                      onChange={(e) =>
                        updateSelectedStep((st) => ({
                          ...st,
                          onFailAction: e.target.value as OnFailAction,
                        }))
                      }
                      className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5]"
                    >
                      <option value="HOLD_FOR_SUPERVISOR">
                        HOLD FOR SUPERVISOR
                      </option>
                      <option value="ROUTE_RED_BIN">ROUTE TO RED BIN</option>
                      <option value="JUMP_TO_STEP">JUMP TO STEP</option>
                    </select>
                  </div>
                </div>

                {selectedStep.onFailAction === "JUMP_TO_STEP" && (
                  <div>
                    <label className="block font-mono text-[10px] text-[#737373] mb-1">
                      ON FAIL JUMP TARGET
                    </label>
                    <select
                      value={selectedStep.onFailJumpStepId ?? ""}
                      onChange={(e) =>
                        updateSelectedStep((st) => ({
                          ...st,
                          onFailJumpStepId: e.target.value,
                        }))
                      }
                      className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5]"
                    >
                      {selectedSop?.steps.map((s) => (
                        <option key={s.stepId} value={s.stepId}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {/* RIGHT COLUMN (~30%): Live Floor Preview & Publish */}
        <aside className="w-[30%] h-full bg-[#111111] flex flex-col justify-between min-w-0">
          <div className="p-4 border-b border-[#262626] font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
            LIVE FLOOR HUD PREVIEW
          </div>

          <div className="flex-1 p-5 overflow-y-auto space-y-4">
            {selectedStep ? (
              <div className="border border-[#262626] bg-[#0A0A0A] p-4 space-y-4">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-[#737373]">
                  <span>{selectedSop?.standardCode}</span>
                  <span className="text-[#00E676]">
                    GATE: {selectedStep.validatedBy}
                  </span>
                </div>

                <div className="font-sans text-2xl font-bold leading-tight text-[#F5F5F5]">
                  {selectedStep.instruction}
                </div>

                {selectedStep.thresholdRule?.enabled && (
                  <div className="border border-[#00E676] bg-[#111111] p-2.5 font-mono text-[11px] text-[#00E676] tabular-nums">
                    ALLOWED RANGE: {selectedStep.thresholdRule.minValid ?? "-∞"} –{" "}
                    {selectedStep.thresholdRule.maxValid ?? "∞"}{" "}
                    {selectedStep.thresholdRule.unit} (
                    {selectedStep.thresholdRule.metricName})
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                  {selectedStep.hardware.cameraAccess && (
                    <span className="px-2 py-0.5 border border-[#00E676] text-[#00E676]">
                      CAM ACTIVE
                    </span>
                  )}
                  {selectedStep.hardware.barcodeInterlock && (
                    <span className="px-2 py-0.5 border border-[#FFB300] text-[#FFB300]">
                      SCAN LOCK
                    </span>
                  )}
                  {selectedStep.hardware.voiceEnabled && (
                    <span className="px-2 py-0.5 border border-[#262626] text-[#F5F5F5]">
                      VOICE ON
                    </span>
                  )}
                </div>

                {selectedStep.references.images.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#262626]">
                    {selectedStep.references.images.map((img) => (
                      <div key={img.id} className="border border-[#262626] p-1">
                        <img
                          src={img.dataUrl}
                          alt={img.label}
                          className="w-full h-16 object-cover"
                        />
                        <div className="font-mono text-[9px] text-[#737373] truncate mt-1">
                          {img.type}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-[#262626] font-mono text-[10px] text-[#737373]">
                  ON PASS -&gt; {selectedStep.onPassNextStepId} // ON FAIL -&gt;{" "}
                  {selectedStep.onFailAction}
                </div>
              </div>
            ) : (
              <div className="font-mono text-xs text-[#737373]">
                SELECT A STEP TO PREVIEW
              </div>
            )}
          </div>

          {/* Bottom Docked Publish Button */}
          <div className="p-4 border-t border-[#262626] bg-[#0A0A0A]">
            <button
              type="button"
              onClick={handlePublishAndActivate}
              className="w-full py-3.5 bg-[#00E676] text-[#0A0A0A] hover:bg-[#00C864] font-mono text-xs font-bold uppercase tracking-[0.15em] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>PUBLISH &amp; ACTIVATE ON FLOOR</span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
