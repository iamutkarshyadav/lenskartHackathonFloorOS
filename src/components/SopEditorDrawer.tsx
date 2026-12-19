"use client";

import React, { useEffect, useState } from "react";
import { X, Save, RotateCcw, Plus, Trash2 } from "lucide-react";
import {
  CustomSopStepInput,
  DynamicSopConfig,
  TargetPart,
  WorkflowMode,
} from "@/types/workflow";
import { getAllEditableSopSteps } from "@/data/sops";
import {
  broadcastFloorMessage,
  readStoredSopConfig,
  saveStoredSopConfig,
} from "@/lib/broadcast";

interface SopEditorDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function SopEditorDrawer({ open, onClose }: SopEditorDrawerProps) {
  const editableSteps = getAllEditableSopSteps();
  const [config, setConfig] = useState<DynamicSopConfig>({
    overrides: {},
    customSteps: [],
  });
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // New Custom Step Form
  const [newMode, setNewMode] = useState<WorkflowMode>("factory");
  const [newTitle, setNewTitle] = useState("");
  const [newInstruction, setNewInstruction] = useState("");
  const [newPart, setNewPart] = useState<TargetPart>("all");
  const [newSec, setNewSec] = useState(15);

  useEffect(() => {
    if (open) {
      setConfig(readStoredSopConfig());
      setSavedNotice(null);
    }
  }, [open]);

  if (!open) return null;

  const updateOverrideField = (
    stepId: string,
    field: "targetSec" | "instructionTemplate" | "enabled",
    value: string | number | boolean
  ) => {
    setConfig((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        [stepId]: {
          ...prev.overrides[stepId],
          stepId,
          [field]: value,
        },
      },
    }));
  };

  const handleAddCustomStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newInstruction.trim()) return;
    const customStep: CustomSopStepInput = {
      id: `custom-${Date.now()}`,
      mode: newMode,
      title: newTitle.trim(),
      instructionTemplate: newInstruction.trim().toUpperCase(),
      targetPart: newPart,
      targetSec: Math.max(5, newSec || 15),
    };
    setConfig((prev) => ({
      ...prev,
      customSteps: [...prev.customSteps, customStep],
    }));
    setNewTitle("");
    setNewInstruction("");
    setSavedNotice("CUSTOM STEP ADDED TO DRAFT — CLICK PUSH LIVE TO FLOOR");
  };

  const handleRemoveCustomStep = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      customSteps: prev.customSteps.filter((c) => c.id !== id),
    }));
  };

  const handlePushLive = () => {
    saveStoredSopConfig(config);
    broadcastFloorMessage({ type: "SOP_OVERRIDE", payload: config });
    setSavedNotice("LIVE SOP CONFIG PUSHED TO FLOOR HUD");
  };

  const handleResetDefaults = () => {
    const empty: DynamicSopConfig = { overrides: {}, customSteps: [] };
    setConfig(empty);
    saveStoredSopConfig(empty);
    broadcastFloorMessage({ type: "SOP_OVERRIDE", payload: empty });
    setSavedNotice("SOP OVERRIDES & CUSTOM STEPS CLEARED");
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0A0A0A]/80 flex justify-end">
      <aside className="w-full max-w-[560px] h-full bg-[#111111] border-l border-[#262626] flex flex-col">
        {/* Header */}
        <div className="h-[48px] px-5 border-b border-[#262626] flex items-center justify-between shrink-0">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#F5F5F5]">
            LIVE SOP BUILDER // ZERO-DEPLOY OVERRIDE
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
            aria-label="Close SOP Editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Inject Brand-New Custom Step */}
          <form
            onSubmit={handleAddCustomStep}
            className="border border-[#00E676] bg-[#0A0A0A] p-4 space-y-3"
          >
            <div className="font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-[#00E676]">
              + INJECT CUSTOM SOP STEP
            </div>

            <div className="grid grid-cols-3 gap-2">
              <select
                value={newMode}
                onChange={(e) => setNewMode(e.target.value as WorkflowMode)}
                className="bg-[#111111] border border-[#262626] px-2 py-1.5 font-mono text-[11px] uppercase text-[#F5F5F5] focus:outline-none"
              >
                <option value="factory">FACTORY</option>
                <option value="store">STORE</option>
              </select>

              <select
                value={newPart}
                onChange={(e) => setNewPart(e.target.value as TargetPart)}
                className="bg-[#111111] border border-[#262626] px-2 py-1.5 font-mono text-[11px] uppercase text-[#F5F5F5] focus:outline-none"
              >
                <option value="all">ALL PARTS</option>
                <option value="left_lens">LEFT LENS</option>
                <option value="right_lens">RIGHT LENS</option>
                <option value="bridge">BRIDGE</option>
                <option value="hinges">HINGES</option>
              </select>

              <input
                type="number"
                min={5}
                max={300}
                value={newSec}
                onChange={(e) => setNewSec(Number(e.target.value) || 15)}
                className="bg-[#111111] border border-[#262626] px-2 py-1.5 font-mono text-[11px] tabular-nums text-[#F5F5F5] focus:outline-none"
                placeholder="SLA (s)"
              />
            </div>

            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="STEP TITLE (E.G. UV TINT VERIFICATION)"
              className="w-full bg-[#111111] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
            />

            <input
              type="text"
              value={newInstruction}
              onChange={(e) => setNewInstruction(e.target.value)}
              placeholder="INSTRUCTION (E.G. VERIFY UV400 METER >= 99% FOR {{orderId}})"
              className="w-full bg-[#111111] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
            />

            <button
              type="submit"
              className="flex items-center gap-1.5 px-3 py-1.5 border border-[#00E676] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ADD CUSTOM STEP</span>
            </button>
          </form>

          {/* Custom Steps List */}
          {config.customSteps.length > 0 && (
            <div className="space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
                INJECTED CUSTOM STEPS ({config.customSteps.length})
              </div>
              {config.customSteps.map((c) => (
                <div
                  key={c.id}
                  className="border border-[#00E676]/50 bg-[#0A0A0A] p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] font-bold text-[#00E676] uppercase">
                      {c.mode.toUpperCase()} // {c.title} ({c.targetSec}s)
                    </div>
                    <div className="font-mono text-[10px] text-[#737373] truncate">
                      {c.instructionTemplate}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveCustomStep(c.id)}
                    className="p-1 text-[#737373] hover:text-[#FF3B30] cursor-pointer"
                    aria-label="Remove custom step"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Existing Steps with ON/OFF Toggles */}
          <div className="space-y-3">
            <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
              STANDARD WORKFLOW STEPS (TOGGLE ON/OFF OR EDIT SLA)
            </div>
            {editableSteps.map(({ group, step }) => {
              const override = config.overrides[step.id];
              const isEnabled = override?.enabled !== false;
              const currentSla = override?.targetSec ?? step.targetSec;
              const currentInstruction =
                override?.instructionTemplate ?? step.instructionTemplate;

              return (
                <div
                  key={step.id}
                  className={`border bg-[#0A0A0A] p-3.5 space-y-2.5 ${
                    isEnabled ? "border-[#262626]" : "border-[#262626] opacity-50"
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.15em]">
                    <span className="text-[#00E676] font-bold">
                      {group} // {step.code} — {step.title.toUpperCase()}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateOverrideField(step.id, "enabled", !isEnabled)
                      }
                      className={`px-2 py-0.5 border font-mono text-[10px] font-bold cursor-pointer ${
                        isEnabled
                          ? "border-[#00E676] text-[#00E676]"
                          : "border-[#FF3B30] text-[#FF3B30]"
                      }`}
                    >
                      {isEnabled ? "ON" : "SKIPPED"}
                    </button>
                  </div>

                  <input
                    type="text"
                    value={currentInstruction}
                    onChange={(e) =>
                      updateOverrideField(
                        step.id,
                        "instructionTemplate",
                        e.target.value
                      )
                    }
                    className="w-full bg-[#111111] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
                  />

                  <div className="flex items-center justify-between gap-4">
                    <label className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#737373]">
                      SLA TARGET (SECONDS)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={300}
                      value={currentSla}
                      onChange={(e) =>
                        updateOverrideField(
                          step.id,
                          "targetSec",
                          Math.max(5, Number(e.target.value) || 5)
                        )
                      }
                      className="w-24 bg-[#111111] border border-[#262626] px-2.5 py-1 font-mono text-xs text-[#F5F5F5] tabular-nums text-right focus:outline-none focus:border-[#00E676]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-[#262626] bg-[#111111] p-4 space-y-3 shrink-0">
          {savedNotice && (
            <div className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#00E676]">
              {savedNotice}
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="flex items-center gap-1.5 px-3 py-2 border border-[#262626] bg-[#0A0A0A] font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>RESTORE DEFAULTS</span>
            </button>

            <button
              type="button"
              onClick={handlePushLive}
              className="flex items-center gap-1.5 px-5 py-2 bg-[#00E676] text-[#0A0A0A] font-mono text-xs font-bold uppercase tracking-[0.15em] cursor-pointer hover:bg-[#00C864]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>PUSH LIVE TO FLOOR</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
