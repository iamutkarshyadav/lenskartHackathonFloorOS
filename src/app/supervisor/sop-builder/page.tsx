"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Copy,
  Cpu,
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
  hydrateSopsFromDb,
  interpolateOrderTemplate,
  saveSop,
} from "@/data/sops";
import { MOCK_ORDERS } from "@/data/mockOrders";
import {
  STATION_ID,
  appendStoredEvent,
  broadcastFloorMessage,
} from "@/lib/broadcast";
import { GlassesSchematic } from "@/components/GlassesSchematic";
import {
  UserBadgeControls,
  useCurrentUser,
} from "@/components/UserBadgeControls";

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

const PREVIEW_SAMPLE_ORDER = MOCK_ORDERS[0];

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
  const currentUser = useCurrentUser();
  const [sops, setSops] = useState<SopDefinition[]>(DEFAULT_SOP_DEFINITIONS);
  const [selectedSopId, setSelectedSopId] = useState<string>(
    DEFAULT_SOP_DEFINITIONS[0].id
  );
  const [selectedStepId, setSelectedStepId] = useState<string>(
    DEFAULT_SOP_DEFINITIONS[0].steps[0].stepId
  );
  const [publishBanner, setPublishBanner] = useState<string | null>(null);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [aiSopPrompt, setAiSopPrompt] = useState("");
  const [aiGenerating, setAiGenerating] = useState(false);

  const [uploadTag, setUploadTag] =
    useState<SopReferenceImage["type"]>("PASS_STANDARD");
  const [docTitle, setDocTitle] = useState("");
  const [docContent, setDocContent] = useState("");
  const [stepConfigTab, setStepConfigTab] = useState<
    "BASIC" | "HARDWARE" | "THRESHOLDS" | "DOCS"
  >("BASIC");
  const [mobilePane, setMobilePane] = useState<"LIBRARY" | "EDITOR" | "PREVIEW">(
    "EDITOR"
  );

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      const loaded = getAllSops();
      setSops(loaded);
      if (loaded.length > 0) {
        setSelectedSopId(loaded[0].id);
        if (loaded[0].steps.length > 0) {
          setSelectedStepId(loaded[0].steps[0].stepId);
        }
      }
      void hydrateSopsFromDb().then((merged) => {
        if (!active || merged.length === 0) return;
        setSops(merged);
      });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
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
    const { sops: next, persisted } = saveSop(newSop);
    setSops(next);
    setQuotaError(
      persisted ? null : "LOCALSTORAGE QUOTA EXCEEDED — REMOVE LARGE IMAGES"
    );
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
    const { sops: next, persisted } = saveSop(copy);
    setSops(next);
    setQuotaError(
      persisted ? null : "LOCALSTORAGE QUOTA EXCEEDED — REMOVE LARGE IMAGES"
    );
    setSelectedSopId(copy.id);
    if (copy.steps[0]) setSelectedStepId(copy.steps[0].stepId);
  };

  const handleAiGenerateSop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiSopPrompt.trim() || aiGenerating) return;
    setAiGenerating(true);
    setQuotaError(null);
    try {
      const res = await fetch("/api/generate-sop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: aiSopPrompt.trim() }),
      });
      const data = (await res.json()) as SopDefinition & { error?: string };
      if (!res.ok || !data.steps) {
        throw new Error(data.error || "AI SOP generation failed");
      }
      const { sops: next, persisted } = saveSop(data);
      setSops(next);
      setQuotaError(persisted ? null : "LOCALSTORAGE QUOTA EXCEEDED");
      setSelectedSopId(data.id);
      if (data.steps[0]) setSelectedStepId(data.steps[0].stepId);
      setAiSopPrompt("");
      setPublishBanner(
        `AI GENERATED "${data.name.toUpperCase()}" (${data.steps.length} STEPS) — REVIEW & PUBLISH`
      );
    } catch (err) {
      setQuotaError(
        err instanceof Error ? err.message : "AI SOP generation failed"
      );
    } finally {
      setAiGenerating(false);
    }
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
      const rawUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawUrl) return;

      const imgEl = new Image();
      imgEl.onload = () => {
        const maxWidth = 800;
        const scale = imgEl.width > maxWidth ? maxWidth / imgEl.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(imgEl.width * scale);
        canvas.height = Math.round(imgEl.height * scale);
        const ctx = canvas.getContext("2d");
        const compressedUrl = ctx
          ? (ctx.drawImage(imgEl, 0, 0, canvas.width, canvas.height),
            canvas.toDataURL("image/jpeg", 0.75))
          : rawUrl;

        const newImg: SopReferenceImage = {
          id: `img-${Date.now()}`,
          label: file.name,
          type: uploadTag,
          dataUrl: compressedUrl,
        };
        updateSelectedStep((st) => ({
          ...st,
          references: {
            ...st.references,
            images: [...st.references.images, newImg],
          },
        }));
      };
      imgEl.src = rawUrl;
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
    const { sops: nextList, persisted } = saveSop(activated);
    setSops(nextList);

    if (!persisted) {
      setQuotaError(
        "SAVE FAILED: LOCALSTORAGE QUOTA EXCEEDED. REMOVE OR SHRINK REFERENCE IMAGES."
      );
      setPublishBanner(null);
      return;
    }

    setQuotaError(null);
    const ev = {
      id: `sop-pub-${Date.now()}`,
      timestamp: new Date().toISOString(),
      stationId: STATION_ID,
      mode:
        activated.category === "FACTORY"
          ? ("factory" as const)
          : ("store" as const),
      orderId: activated.standardCode,
      stepId: activated.id,
      stepTitle: activated.name,
      eventType: "SOP_PUBLISHED" as const,
      defectReason: `ACTIVATED ${activated.category} (${activated.steps.length} STEPS)`,
    };
    appendStoredEvent(ev);
    broadcastFloorMessage({ type: "STATION_EVENT", payload: ev });
    broadcastFloorMessage({ type: "SOP_PUBLISHED", payload: activated });
    setPublishBanner(
      `PUBLISHED & ACTIVATED "${activated.name.toUpperCase()}" ON FLOOR HUD`
    );
  };

  const interpolatedInstruction = selectedStep
    ? interpolateOrderTemplate(selectedStep.instruction, PREVIEW_SAMPLE_ORDER)
    : "";

  const interpolatedSubNote = selectedStep?.subNote
    ? interpolateOrderTemplate(selectedStep.subNote, PREVIEW_SAMPLE_ORDER)
    : "";

  const inputClass =
    "bg-[#121212] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5] focus:border-[#71717A] outline-none";
  const secondaryBtnClass =
    "bg-[#161616] border border-[#2A2A2A] text-[#E4E4E7] hover:border-[#52525B] hover:bg-[#1E1E1E] font-mono text-[10px] uppercase tracking-[0.12em] cursor-pointer transition-colors";

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#080808] text-[#F5F5F5]">
      {/* TOP BAR (56px — 4 clean zones) */}
      <header className="h-[56px] shrink-0 border-b border-[#1F1F1F] bg-[#111111] px-5 flex items-center justify-between">
        {/* ZONE 1: Brand + Page Title */}
        <div className="flex items-center gap-3 pr-4 border-r border-[#1F1F1F] h-full min-w-0">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#F5F5F5] whitespace-nowrap">
            FLOOR-OS {"//"} SOP STUDIO
          </span>
        </div>

        {/* ZONE 2: Active SOP Context Pill */}
        <div className="hidden lg:flex items-center gap-3 px-4 border-r border-[#1F1F1F] h-full min-w-0 flex-1">
          {selectedSop && (
            <div className="flex items-center gap-2 px-2.5 py-1 border border-[#1F1F1F] bg-[#0A0A0A] font-mono text-[10px] uppercase tracking-[0.14em] truncate">
              <span className="text-[#00E676] font-bold truncate">
                {selectedSop.name}
              </span>
              <span className="text-[#3F3F46]">{"//"}</span>
              <span className="text-[#737373]">{selectedSop.category}</span>
            </div>
          )}
          {publishBanner && (
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#00E676] truncate">
              {publishBanner}
            </span>
          )}
          {quotaError && (
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#EF4444] truncate">
              {quotaError}
            </span>
          )}
        </div>

        {/* ZONE 3: Workspace Navigation */}
        <div className="flex items-center gap-2 px-4 border-r border-[#1F1F1F] h-full shrink-0">
          <Link
            href="/supervisor"
            className={`flex items-center gap-1.5 px-2.5 py-1 ${secondaryBtnClass}`}
          >
            <ArrowLeft className="w-3 h-3" />
            <span>CONTROL TOWER</span>
          </Link>
          <Link
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className={`px-2.5 py-1 ${secondaryBtnClass}`}
          >
            OPEN FLOOR HUD
          </Link>
        </div>

        {/* ZONE 4: User Badge */}
        <div className="pl-4 shrink-0">
          <UserBadgeControls user={currentUser} />
        </div>
      </header>

      {/* iPad / Compact Pane Switcher (< 1280px) */}
      <nav className="xl:hidden shrink-0 border-b border-[#1F1F1F] bg-[#0A0A0A] px-5 flex items-center gap-2">
        {(
          [
            { id: "LIBRARY", label: "01 LIBRARY & STEPS" },
            { id: "EDITOR", label: "02 STEP EDITOR" },
            { id: "PREVIEW", label: "03 LIVE PREVIEW" },
          ] as const
        ).map((pane) => (
          <button
            key={pane.id}
            type="button"
            onClick={() => setMobilePane(pane.id)}
            className={`px-3 py-3 font-mono text-[10px] uppercase tracking-[0.14em] border-b-2 cursor-pointer transition-colors ${
              mobilePane === pane.id
                ? "border-[#00E676] text-[#F5F5F5] font-bold"
                : "border-transparent text-[#71717A] hover:text-[#F5F5F5]"
            }`}
          >
            {pane.label}
          </button>
        ))}
      </nav>

      {/* 3-COLUMN STUDIO WORKSPACE */}
      <div className="flex-1 flex min-h-0">
        {/* LEFT COLUMN (~26%): AI Generator, Library & Step Stack */}
        <aside
          className={`${
            mobilePane === "LIBRARY" ? "flex w-full" : "hidden"
          } xl:flex xl:w-[26%] h-full border-r border-[#1F1F1F] bg-[#0D0D0D] flex-col min-w-0`}
        >
          {/* 1-Click AI SOP Generator */}
          <form
            onSubmit={handleAiGenerateSop}
            className="p-3.5 border-b border-[#1F1F1F] space-y-2.5"
          >
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.15em] text-[#A1A1AA]">
              <Cpu className="w-3 h-3 text-[#71717A]" />
              <span>AI GENERATE SOP</span>
            </div>
            <input
              type="text"
              value={aiSopPrompt}
              onChange={(e) => setAiSopPrompt(e.target.value)}
              placeholder="E.G. RIMLESS TITANIUM 0.40-0.55 NM + QC"
              className={`w-full ${inputClass} placeholder:text-[#52525B]`}
            />
            <button
              type="submit"
              disabled={aiGenerating || !aiSopPrompt.trim()}
              className={`w-full py-1.5 font-bold disabled:opacity-40 ${secondaryBtnClass}`}
            >
              {aiGenerating ? "GENERATING SOP..." : "AI GENERATE SOP"}
            </button>
          </form>

          {/* SOP Library Header */}
          <div className="p-3.5 border-b border-[#1F1F1F] space-y-2.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#A1A1AA]">
              SOP LIBRARY ({sops.length})
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleNewSop}
                className={`flex items-center justify-center gap-1 py-1.5 font-bold ${secondaryBtnClass}`}
              >
                <Plus className="w-3 h-3" />
                <span>NEW SOP</span>
              </button>
              <button
                type="button"
                onClick={handleDuplicateSop}
                className={`flex items-center justify-center gap-1 py-1.5 ${secondaryBtnClass}`}
              >
                <Copy className="w-3 h-3" />
                <span>DUPLICATE</span>
              </button>
            </div>
          </div>

          {/* SOP List */}
          <div className="max-h-[30%] overflow-y-auto border-b border-[#1F1F1F] divide-y divide-[#1F1F1F]">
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
                    isSelected
                      ? "bg-[#161616] border-l-2 border-l-[#00E676]"
                      : "hover:bg-[#121212]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#F5F5F5] truncate">
                      {sop.name}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {sop.isActive && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#161616] border border-[#2A2A2A] font-mono text-[9px] text-[#00E676]">
                          <span className="w-1.5 h-1.5 bg-[#00E676]" />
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
                          className="p-0.5 text-[#52525B] hover:text-[#EF4444] cursor-pointer"
                          aria-label="Delete SOP"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="font-mono text-[10px] text-[#71717A] uppercase mt-1">
                    {sop.category} {"//"} {sop.standardCode}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Step Stack */}
          <div className="p-3.5 border-b border-[#1F1F1F] flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#A1A1AA]">
              STEP STACK ({selectedSop?.steps.length ?? 0})
            </span>
            <button
              type="button"
              onClick={handleAddStep}
              className={`flex items-center gap-1 px-2.5 py-1 font-bold ${secondaryBtnClass}`}
            >
              <Plus className="w-3 h-3" />
              <span>ADD STEP</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#1F1F1F]">
            {selectedSop?.steps.map((step, idx) => {
              const isStepSelected = step.stepId === selectedStep?.stepId;
              return (
                <div
                  key={step.stepId}
                  onClick={() => setSelectedStepId(step.stepId)}
                  className={`p-3 cursor-pointer transition-colors ${
                    isStepSelected
                      ? "bg-[#161616] border-l-2 border-l-[#00E676]"
                      : "hover:bg-[#121212]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#E4E4E7] truncate">
                      {String(idx + 1).padStart(2, "0")}. {step.title}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveStep(idx, -1);
                        }}
                        className="p-0.5 text-[#52525B] hover:text-[#E4E4E7] cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveStep(idx, 1);
                        }}
                        className="p-0.5 text-[#52525B] hover:text-[#E4E4E7] cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteStep(step.stepId);
                        }}
                        className="p-0.5 text-[#52525B] hover:text-[#EF4444] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Calm Monochrome Capability Tags */}
                  <div className="flex flex-wrap gap-1 mt-1.5 font-mono text-[9px]">
                    {step.hardware.cameraAccess && (
                      <span className="px-1.5 py-0.5 bg-[#1A1A1A] text-[#A1A1AA] border border-[#2A2A2A]">
                        [CAM]
                      </span>
                    )}
                    {step.hardware.barcodeInterlock && (
                      <span className="px-1.5 py-0.5 bg-[#1A1A1A] text-[#A1A1AA] border border-[#2A2A2A]">
                        [SCAN]
                      </span>
                    )}
                    {step.thresholdRule?.enabled && (
                      <span className="px-1.5 py-0.5 bg-[#1A1A1A] text-[#A1A1AA] border border-[#2A2A2A]">
                        [THR]
                      </span>
                    )}
                    {(step.references.images.length > 0 ||
                      step.references.docs.length > 0) && (
                      <span className="px-1.5 py-0.5 bg-[#1A1A1A] text-[#A1A1AA] border border-[#2A2A2A]">
                        [DOC]
                      </span>
                    )}
                    {step.validatedBy === "SUPERVISOR_SIGNOFF" && (
                      <span className="px-1.5 py-0.5 bg-[#1A1A1A] text-[#A1A1AA] border border-[#2A2A2A]">
                        [SUP]
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* CENTER COLUMN (~44%): Tabbed Step Configurator */}
        <section
          className={`${
            mobilePane === "EDITOR" ? "flex w-full" : "hidden"
          } xl:flex xl:w-[44%] h-full border-r border-[#1F1F1F] bg-[#0A0A0A] flex-col min-w-0`}
        >
          {selectedSop && (
            <div className="py-4 px-7 border-b border-[#1F1F1F] space-y-2.5 shrink-0">
              <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#A1A1AA]">
                <span className="text-[#52525B] mr-2">00</span>SOP METADATA
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={selectedSop.name}
                  onChange={(e) =>
                    updateSelectedSop((s) => ({ ...s, name: e.target.value }))
                  }
                  placeholder="SOP Name"
                  className={inputClass}
                />
                <select
                  value={selectedSop.category}
                  onChange={(e) =>
                    updateSelectedSop((s) => ({
                      ...s,
                      category: e.target.value as SopCategory,
                    }))
                  }
                  className={inputClass}
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat} className="bg-[#121212]">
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
                  className={inputClass}
                />
              </div>
            </div>
          )}

          {/* 4 SUB-TABS FOR SELECTED STEP */}
          {selectedStep && (
            <>
              <nav className="border-b border-[#1F1F1F] bg-[#111111] px-7 flex items-center gap-1 shrink-0 overflow-x-auto">
                {(
                  [
                    { id: "BASIC", label: "01 BASIC" },
                    { id: "HARDWARE", label: "02 HARDWARE & GATES" },
                    { id: "THRESHOLDS", label: "03 THRESHOLDS" },
                    { id: "DOCS", label: "04 DOCS & IMAGES" },
                  ] as const
                ).map((tab) => {
                  const isActive = stepConfigTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStepConfigTab(tab.id)}
                      className={`px-3 py-3 font-mono text-[10px] uppercase tracking-[0.14em] border-b-2 whitespace-nowrap cursor-pointer transition-colors ${
                        isActive
                          ? "border-[#00E676] text-[#F5F5F5] font-bold"
                          : "border-transparent text-[#71717A] hover:text-[#F5F5F5]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>

              <div className="flex-1 overflow-y-auto px-7 py-6 space-y-5">
                {/* TAB 1: 01 BASIC */}
                {stepConfigTab === "BASIC" && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="col-span-2">
                        <label className="block font-mono text-[10px] text-[#71717A] mb-1.5">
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
                          className={`w-full ${inputClass}`}
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] text-[#71717A] mb-1.5">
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
                          className={`w-full tabular-nums ${inputClass}`}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="font-mono text-[10px] text-[#71717A]">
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
                              className="px-1.5 py-0.5 bg-[#161616] border border-[#2A2A2A] text-[#E4E4E7] hover:border-[#52525B] hover:bg-[#1E1E1E] font-mono text-[9px] cursor-pointer"
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        value={selectedStep.instruction}
                        onChange={(e) =>
                          updateSelectedStep((st) => ({
                            ...st,
                            instruction: e.target.value,
                          }))
                        }
                        className={`w-full ${inputClass}`}
                      />
                    </div>

                    <div>
                      <label className="block font-mono text-[10px] text-[#71717A] mb-1.5">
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
                        className={`w-full uppercase ${inputClass}`}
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
                )}

                {/* TAB 2: 02 HARDWARE & GATES */}
                {stepConfigTab === "HARDWARE" && (
                  <div className="space-y-5">
                    <div className="space-y-3">
                      <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#A1A1AA] font-bold">
                        HARDWARE INTERLOCKS
                      </div>
                      <div className="grid grid-cols-3 gap-2.5">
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
                          className={`py-2 px-3 border font-mono text-[10px] font-bold uppercase flex items-center gap-2 cursor-pointer transition-colors ${
                            selectedStep.hardware.cameraAccess
                              ? "bg-[#171717] border-[#52525B] text-[#F5F5F5]"
                              : "bg-[#111111] border-[#262626] text-[#71717A]"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 shrink-0 ${
                              selectedStep.hardware.cameraAccess
                                ? "bg-[#00E676]"
                                : "bg-[#3F3F46]"
                            }`}
                          />
                          <span>CAMERA ACCESS</span>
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
                          className={`py-2 px-3 border font-mono text-[10px] font-bold uppercase flex items-center gap-2 cursor-pointer transition-colors ${
                            selectedStep.hardware.barcodeInterlock
                              ? "bg-[#171717] border-[#52525B] text-[#F5F5F5]"
                              : "bg-[#111111] border-[#262626] text-[#71717A]"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 shrink-0 ${
                              selectedStep.hardware.barcodeInterlock
                                ? "bg-[#00E676]"
                                : "bg-[#3F3F46]"
                            }`}
                          />
                          <span>BARCODE LOCK</span>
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
                          className={`py-2 px-3 border font-mono text-[10px] font-bold uppercase flex items-center gap-2 cursor-pointer transition-colors ${
                            selectedStep.hardware.voiceEnabled
                              ? "bg-[#171717] border-[#52525B] text-[#F5F5F5]"
                              : "bg-[#111111] border-[#262626] text-[#71717A]"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 shrink-0 ${
                              selectedStep.hardware.voiceEnabled
                                ? "bg-[#00E676]"
                                : "bg-[#3F3F46]"
                            }`}
                          />
                          <span>VOICE COMMANDS</span>
                        </button>
                      </div>

                      {selectedStep.hardware.cameraAccess && (
                        <div>
                          <label className="block font-mono text-[10px] text-[#71717A] mb-1.5">
                            CUSTOM VISION PROMPT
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
                            className={`w-full ${inputClass}`}
                          />
                        </div>
                      )}

                      {selectedStep.hardware.barcodeInterlock && (
                        <div className="grid grid-cols-2 gap-2.5">
                          <select
                            value={
                              selectedStep.hardware.expectedBarcodeField ??
                              "leftLens"
                            }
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
                            className={inputClass}
                          >
                            <option value="leftLens">leftLens</option>
                            <option value="rightLens">rightLens</option>
                            <option value="awb">awb</option>
                            <option value="custom">custom</option>
                          </select>
                          {selectedStep.hardware.expectedBarcodeField ===
                            "custom" && (
                            <input
                              type="text"
                              value={
                                selectedStep.hardware.customBarcodeValue ?? ""
                              }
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
                              className={`uppercase ${inputClass}`}
                            />
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-4 border-t border-[#1F1F1F] space-y-4">
                      <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#A1A1AA] font-bold">
                        VALIDATED BY &amp; BRANCHING
                      </div>

                      <div className="grid grid-cols-5 gap-1.5">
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
                            className={`py-2 px-1 border font-mono text-[9px] font-bold uppercase cursor-pointer transition-colors ${
                              selectedStep.validatedBy === opt.id
                                ? "bg-[#171717] border-[#52525B] text-[#F5F5F5]"
                                : "bg-[#111111] border-[#262626] text-[#71717A]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block font-mono text-[10px] text-[#71717A] mb-1.5">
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
                            className={`w-full ${inputClass}`}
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
                          <label className="block font-mono text-[10px] text-[#71717A] mb-1.5">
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
                            className={`w-full ${inputClass}`}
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
                          <label className="block font-mono text-[10px] text-[#71717A] mb-1.5">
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
                            className={`w-full ${inputClass}`}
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
                  </div>
                )}

                {/* TAB 3: 03 THRESHOLDS */}
                {stepConfigTab === "THRESHOLDS" && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#A1A1AA] font-bold">
                        PHYSICAL TOLERANCE GATE
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedStep((st) => ({
                            ...st,
                            thresholdRule: {
                              enabled: !(st.thresholdRule?.enabled ?? false),
                              metricName:
                                st.thresholdRule?.metricName ??
                                "Hinge Screw Torque",
                              unit: st.thresholdRule?.unit ?? "Nm",
                              minValid: st.thresholdRule?.minValid ?? 0.4,
                              maxValid: st.thresholdRule?.maxValid ?? 0.6,
                              strictCap: st.thresholdRule?.strictCap ?? true,
                            },
                          }))
                        }
                        className={`px-3 py-1 border font-mono text-[10px] font-bold uppercase flex items-center gap-2 cursor-pointer transition-colors ${
                          selectedStep.thresholdRule?.enabled
                            ? "bg-[#171717] border-[#52525B] text-[#F5F5F5]"
                            : "bg-[#111111] border-[#262626] text-[#71717A]"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 shrink-0 ${
                            selectedStep.thresholdRule?.enabled
                              ? "bg-[#00E676]"
                              : "bg-[#3F3F46]"
                          }`}
                        />
                        <span>
                          {selectedStep.thresholdRule?.enabled
                            ? "THRESHOLD: ON"
                            : "ENABLE THRESHOLD"}
                        </span>
                      </button>
                    </div>

                    {selectedStep.thresholdRule?.enabled ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block font-mono text-[10px] text-[#71717A] mb-1.5">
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
                              className={`w-full ${inputClass}`}
                            />
                          </div>
                          <div>
                            <label className="block font-mono text-[10px] text-[#71717A] mb-1.5">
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
                              className={`w-full ${inputClass}`}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                          <div>
                            <label className="block font-mono text-[10px] text-[#71717A] mb-1.5">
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
                              className={`w-full tabular-nums ${inputClass}`}
                            />
                          </div>
                          <div>
                            <label className="block font-mono text-[10px] text-[#71717A] mb-1.5">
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
                              className={`w-full tabular-nums ${inputClass}`}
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
                              className={`w-full py-1.5 border font-mono text-[10px] font-bold uppercase cursor-pointer transition-colors ${
                                selectedStep.thresholdRule.strictCap
                                  ? "bg-[#EF4444]/10 border-[#EF4444]/70 text-[#FCA5A5]"
                                  : "bg-[#111111] border-[#262626] text-[#71717A]"
                              }`}
                            >
                              {selectedStep.thresholdRule.strictCap
                                ? "STRICT HARD-LOCK"
                                : "SOFT WARN"}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="border border-[#1F1F1F] bg-[#111111] p-4 font-mono text-[11px] text-[#71717A]">
                        Threshold gate is disabled for this step. Enable above to enforce min/max numeric tolerances on the Floor HUD.
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4: 04 DOCS & IMAGES */}
                {stepConfigTab === "DOCS" && (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2.5">
                      <select
                        value={uploadTag}
                        onChange={(e) =>
                          setUploadTag(e.target.value as SopReferenceImage["type"])
                        }
                        className={inputClass}
                      >
                        <option value="PASS_STANDARD">PASS STANDARD</option>
                        <option value="FAIL_EXAMPLE">FAIL EXAMPLE</option>
                        <option value="DIAGRAM">DIAGRAM</option>
                      </select>

                      <label
                        className={`flex items-center gap-1.5 px-3 py-1.5 ${secondaryBtnClass}`}
                      >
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
                      <div className="grid grid-cols-3 gap-2.5">
                        {selectedStep.references.images.map((img) => (
                          <div
                            key={img.id}
                            className="border border-[#262626] bg-[#121212] p-1.5 space-y-1"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={img.dataUrl}
                              alt={img.label}
                              className="w-full h-16 object-cover border border-[#1F1F1F]"
                            />
                            <div className="flex items-center justify-between font-mono text-[9px]">
                              <span
                                className={
                                  img.type === "FAIL_EXAMPLE"
                                    ? "text-[#FCA5A5]"
                                    : "text-[#A1A1AA]"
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
                                className="text-[#52525B] hover:text-[#EF4444] cursor-pointer"
                              >
                                DEL
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <form onSubmit={handleAddDoc} className="space-y-2 pt-2">
                      <div className="grid grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          value={docTitle}
                          onChange={(e) => setDocTitle(e.target.value)}
                          placeholder="DOC TITLE"
                          className={inputClass}
                        />
                        <input
                          type="text"
                          value={docContent}
                          onChange={(e) => setDocContent(e.target.value)}
                          placeholder="SPEC NOTE OR PDF URL"
                          className={`col-span-2 ${inputClass}`}
                        />
                      </div>
                      <button
                        type="submit"
                        className={`px-3 py-1.5 ${secondaryBtnClass}`}
                      >
                        + ADD REFERENCE DOC
                      </button>
                    </form>

                    {selectedStep.references.docs.length > 0 && (
                      <div className="space-y-1.5">
                        {selectedStep.references.docs.map((d) => (
                          <div
                            key={d.id}
                            className="border border-[#262626] bg-[#121212] px-3 py-2 flex items-center justify-between font-mono text-[10px]"
                          >
                            <span className="text-[#E4E4E7] truncate">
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
                              className="text-[#52525B] hover:text-[#EF4444] ml-2 cursor-pointer"
                            >
                              DEL
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {/* RIGHT COLUMN (~30%): Live Floor HUD Preview & Publish */}
        <aside
          className={`${
            mobilePane === "PREVIEW" ? "flex w-full" : "hidden"
          } xl:flex xl:w-[30%] h-full bg-[#0D0D0D] cad-dot-grid flex-col justify-between min-w-0`}
        >
          <div className="px-5 py-3 border-b border-[#262626] bg-[#0D0D0D] flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.15em] text-[#A1A1AA]">
            <span>LIVE FLOOR HUD PREVIEW</span>
            <span className="text-[#52525B]">{PREVIEW_SAMPLE_ORDER.orderId}</span>
          </div>

          <div className="flex-1 p-5 overflow-y-auto space-y-4">
            {selectedStep ? (
              <>
                {/* Interpolated Preview Instruction Card */}
                <div className="border border-[#262626] bg-[#111111] p-4 space-y-3">
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-[#71717A]">
                    <span>{selectedSop?.standardCode}</span>
                    <span className="text-[#E4E4E7]">
                      GATE: {selectedStep.validatedBy}
                    </span>
                  </div>

                  <div className="font-sans text-xl font-bold leading-tight text-[#F5F5F5]">
                    {interpolatedInstruction}
                  </div>

                  {interpolatedSubNote && (
                    <div className="font-mono text-[11px] text-[#71717A]">
                      {interpolatedSubNote}
                    </div>
                  )}

                  {selectedStep.thresholdRule?.enabled && (
                    <div className="border border-[#262626] bg-[#0A0A0A] p-2.5 font-mono text-[11px] text-[#E4E4E7] tabular-nums">
                      RANGE: {selectedStep.thresholdRule.minValid ?? "-∞"} –{" "}
                      {selectedStep.thresholdRule.maxValid ?? "∞"}{" "}
                      {selectedStep.thresholdRule.unit} (
                      {selectedStep.thresholdRule.metricName})
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5 font-mono text-[9px]">
                    {selectedStep.hardware.cameraAccess && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#171717] border border-[#2A2A2A] text-[#E4E4E7]">
                        <span className="w-1.5 h-1.5 bg-[#00E676]" />
                        CAM ACTIVE
                      </span>
                    )}
                    {selectedStep.hardware.barcodeInterlock && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#171717] border border-[#2A2A2A] text-[#E4E4E7]">
                        <span className="w-1.5 h-1.5 bg-[#00E676]" />
                        SCAN LOCK
                      </span>
                    )}
                    {selectedStep.hardware.voiceEnabled && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#171717] border border-[#2A2A2A] text-[#E4E4E7]">
                        <span className="w-1.5 h-1.5 bg-[#00E676]" />
                        VOICE ON
                      </span>
                    )}
                  </div>

                  {selectedStep.references.images.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1F1F1F]">
                      {selectedStep.references.images.map((img) => (
                        <div key={img.id} className="border border-[#262626] p-1">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={img.dataUrl}
                            alt={img.label}
                            className="w-full h-14 object-cover"
                          />
                          <div className="font-mono text-[9px] text-[#71717A] truncate mt-1">
                            {img.type}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Miniature GlassesSchematic CAD Preview */}
                <div className="h-[190px] border border-[#262626] overflow-hidden">
                  <GlassesSchematic
                    activePart={selectedStep.targetPart}
                    status="active"
                    telemetryLabel={`TARGET: ${selectedStep.targetPart.toUpperCase()}`}
                    orderId={PREVIEW_SAMPLE_ORDER.orderId}
                  />
                </div>

                {/* Clean 2-Row Routing Summary */}
                <div className="border border-[#262626] bg-[#111111] divide-y divide-[#1F1F1F] font-mono text-[10px]">
                  <div className="px-3 py-2 flex items-center justify-between">
                    <span className="text-[#71717A]">ON PASS -&gt;</span>
                    <span className="text-[#E4E4E7] font-bold">
                      {selectedStep.onPassNextStepId}
                    </span>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between">
                    <span className="text-[#71717A]">ON FAIL -&gt;</span>
                    <span className="text-[#E4E4E7] font-bold">
                      {selectedStep.onFailAction}
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <div className="font-mono text-xs text-[#71717A]">
                SELECT A STEP TO PREVIEW
              </div>
            )}
          </div>

          {/* Bottom Docked Primary CTA (Strict Signal Green) */}
          <div className="p-4 border-t border-[#262626] bg-[#0D0D0D]">
            <button
              type="button"
              onClick={handlePublishAndActivate}
              className="w-full py-3.5 bg-[#00E676] text-[#0A0A0A] hover:bg-[#00C864] font-mono text-xs font-bold uppercase tracking-[0.15em] flex items-center justify-center gap-2 cursor-pointer transition-colors"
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
