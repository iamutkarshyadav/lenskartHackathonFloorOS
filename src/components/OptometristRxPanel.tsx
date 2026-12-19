"use client";

import React, { useState } from "react";
import { Eye, Send } from "lucide-react";
import { CustomerToken } from "@/types/workflow";
import { validateClinicalRx } from "@/lib/floorEngine";

interface OptometristRxPanelProps {
  onPublishRx: (token: CustomerToken) => void;
}

export function OptometristRxPanel({ onPublishRx }: OptometristRxPanelProps) {
  const [tokenId, setTokenId] = useState("TKN-201");
  const [customerName, setCustomerName] = useState("ROHAN MEHTA");
  const [lensType, setLensType] = useState<"SINGLE VISION" | "PROGRESSIVE">(
    "SINGLE VISION"
  );
  const [pd, setPd] = useState("63.5 mm");

  const [leftSph, setLeftSph] = useState("-4.50");
  const [leftCyl, setLeftCyl] = useState("-1.25");
  const [leftAxis, setLeftAxis] = useState("175°");
  const [leftAdd, setLeftAdd] = useState("+1.75");

  const [rightSph, setRightSph] = useState("-4.00");
  const [rightCyl, setRightCyl] = useState("-1.00");
  const [rightAxis, setRightAxis] = useState("180°");
  const [rightAdd, setRightAdd] = useState("+1.75");

  const [publishedBanner, setPublishedBanner] = useState<string | null>(null);
  const [rxErrors, setRxErrors] = useState<string[]>([]);

  const applyPreset = (preset: "HIGH_MYOPIA" | "ASTIGMATISM" | "PROGRESSIVE") => {
    if (preset === "HIGH_MYOPIA") {
      setLensType("SINGLE VISION");
      setLeftSph("-4.50");
      setLeftCyl("-0.75");
      setLeftAxis("175°");
      setRightSph("-4.25");
      setRightCyl("-0.50");
      setRightAxis("180°");
      setPd("63.5 mm");
    } else if (preset === "ASTIGMATISM") {
      setLensType("SINGLE VISION");
      setLeftSph("-2.00");
      setLeftCyl("-2.50");
      setLeftAxis("170°");
      setRightSph("-1.75");
      setRightCyl("-2.25");
      setRightAxis("10°");
      setPd("64.0 mm");
    } else {
      setLensType("PROGRESSIVE");
      setLeftSph("-1.50");
      setLeftCyl("-0.50");
      setLeftAxis("90°");
      setLeftAdd("+2.00");
      setRightSph("-1.25");
      setRightCyl("-0.50");
      setRightAxis("85°");
      setRightAdd("+2.00");
      setPd("65.0 mm");
    }
  };

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanToken = tokenId.trim().toUpperCase() || `TKN-${Math.floor(100 + Math.random() * 899)}`;
    const coating =
      Math.max(Math.abs(parseFloat(leftSph) || 0), Math.abs(parseFloat(rightSph) || 0)) >= 4.0
        ? "1.67 HIGH-INDEX AR"
        : "HYDRO-AR + BLU-CUT";

    const rxPayload = {
      left: {
        sph: leftSph.trim(),
        cyl: leftCyl.trim(),
        axis: leftAxis.trim(),
        add: lensType === "PROGRESSIVE" ? leftAdd.trim() : undefined,
        coating,
      },
      right: {
        sph: rightSph.trim(),
        cyl: rightCyl.trim(),
        axis: rightAxis.trim(),
        add: lensType === "PROGRESSIVE" ? rightAdd.trim() : undefined,
        coating,
      },
      pd: pd.trim(),
    };

    const clinicalCheck = validateClinicalRx(rxPayload);
    if (!clinicalCheck.valid) {
      setRxErrors(clinicalCheck.errors);
      setPublishedBanner(null);
      return;
    }
    setRxErrors([]);

    const payload: CustomerToken = {
      tokenId: cleanToken,
      customerName: customerName.trim().toUpperCase() || "WALK-IN GUEST",
      timestamp: new Date().toISOString(),
      lensType,
      source: "optometrist",
      status: "WAITING",
      rx: rxPayload,
    };

    onPublishRx(payload);
    setPublishedBanner(`RX PUBLISHED FOR ${cleanToken} → SENT TO STYLIST QUEUE`);
    const nextNum = (parseInt(cleanToken.replace(/\D/g, ""), 10) || 200) + 1;
    setTokenId(`TKN-${nextNum}`);
  };

  return (
    <form
      onSubmit={handlePublish}
      className="w-full h-full bg-[#0A0A0A] flex flex-col justify-between select-none overflow-hidden"
    >
      {/* Header strip */}
      <div className="px-5 pt-4 pb-3 border-b border-[#262626] flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
        <span className="flex items-center gap-2 text-[#F5F5F5]">
          <Eye className="w-3.5 h-3.5 text-[#00E676]" />
          OPTOMETRIST // LIVE RX CAPTURE GRID
        </span>
        <span>PHOROPTER_LINK: READY</span>
      </div>

      {/* Main Content */}
      <div className="flex-1 p-5 flex flex-col gap-4 overflow-y-auto">
        {/* 1-Tap Demo Rx Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2 border border-[#1F1F1F] bg-[#111111] px-3.5 py-2.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#737373]">
            QUICK RX PRESETS:
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => applyPreset("HIGH_MYOPIA")}
              className="px-2.5 py-1.5 border border-[#262626] bg-[#0A0A0A] hover:border-[#00E676] font-mono text-[10px] uppercase text-[#F5F5F5] cursor-pointer"
            >
              HIGH MYOPIA (-4.50)
            </button>
            <button
              type="button"
              onClick={() => applyPreset("ASTIGMATISM")}
              className="px-2.5 py-1.5 border border-[#262626] bg-[#0A0A0A] hover:border-[#00E676] font-mono text-[10px] uppercase text-[#F5F5F5] cursor-pointer"
            >
              HIGH CYL (-2.50)
            </button>
            <button
              type="button"
              onClick={() => applyPreset("PROGRESSIVE")}
              className="px-2.5 py-1.5 border border-[#262626] bg-[#0A0A0A] hover:border-[#00E676] font-mono text-[10px] uppercase text-[#F5F5F5] cursor-pointer"
            >
              PROGRESSIVE (+2.00)
            </button>
          </div>
        </div>
        {/* Patient & Lens Type Row */}
        <div className="grid grid-cols-3 border border-[#262626] bg-[#111111]">
          <div className="p-3 border-r border-[#262626]">
            <label className="block font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373] mb-1">
              TOKEN ID
            </label>
            <input
              type="text"
              value={tokenId}
              onChange={(e) => setTokenId(e.target.value)}
              className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs font-bold text-[#00E676] uppercase tabular-nums focus:outline-none focus:border-[#00E676]"
            />
          </div>

          <div className="p-3 border-r border-[#262626]">
            <label className="block font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373] mb-1">
              CUSTOMER NAME
            </label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5] uppercase focus:outline-none focus:border-[#F5F5F5]"
            />
          </div>

          <div className="p-3">
            <label className="block font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373] mb-1">
              PUPILLARY DIST (PD)
            </label>
            <input
              type="text"
              value={pd}
              onChange={(e) => setPd(e.target.value)}
              className="w-full bg-[#0A0A0A] border border-[#262626] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5] tabular-nums focus:outline-none focus:border-[#F5F5F5]"
            />
          </div>
        </div>

        {/* Lens Type Segmented Selector */}
        <div className="flex items-center justify-between border border-[#262626] bg-[#111111] p-3">
          <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
            PRESCRIPTION LENS TYPE
          </span>
          <div className="flex border border-[#262626] bg-[#0A0A0A]">
            {(["SINGLE VISION", "PROGRESSIVE"] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setLensType(type)}
                className={`px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.15em] cursor-pointer ${
                  lensType === type
                    ? "bg-[#F5F5F5] text-[#0A0A0A] font-bold"
                    : "text-[#737373] hover:text-[#F5F5F5]"
                }`}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        {/* Bordered Monospace Rx Input Grid */}
        <div className="border border-[#262626] bg-[#111111]">
          <div className="grid grid-cols-5 border-b border-[#262626] font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
            <div className="p-2.5 border-r border-[#262626]">EYE</div>
            <div className="p-2.5 border-r border-[#262626]">SPH</div>
            <div className="p-2.5 border-r border-[#262626]">CYL</div>
            <div className="p-2.5 border-r border-[#262626]">AXIS</div>
            <div className="p-2.5">ADD</div>
          </div>

          {/* Left Eye (OS) */}
          <div className="grid grid-cols-5 border-b border-[#262626] font-mono text-xs tabular-nums">
            <div className="p-3 border-r border-[#262626] text-[#737373] font-bold flex items-center">
              OS [LEFT]
            </div>
            <div className="p-2 border-r border-[#262626]">
              <input
                type="text"
                value={leftSph}
                onChange={(e) => setLeftSph(e.target.value)}
                className="w-full bg-[#0A0A0A] border border-[#262626] px-2 py-1.5 text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
              />
            </div>
            <div className="p-2 border-r border-[#262626]">
              <input
                type="text"
                value={leftCyl}
                onChange={(e) => setLeftCyl(e.target.value)}
                className="w-full bg-[#0A0A0A] border border-[#262626] px-2 py-1.5 text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
              />
            </div>
            <div className="p-2 border-r border-[#262626]">
              <input
                type="text"
                value={leftAxis}
                onChange={(e) => setLeftAxis(e.target.value)}
                className="w-full bg-[#0A0A0A] border border-[#262626] px-2 py-1.5 text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
              />
            </div>
            <div className="p-2">
              <input
                type="text"
                disabled={lensType !== "PROGRESSIVE"}
                value={lensType === "PROGRESSIVE" ? leftAdd : "—"}
                onChange={(e) => setLeftAdd(e.target.value)}
                className="w-full bg-[#0A0A0A] border border-[#262626] px-2 py-1.5 text-[#F5F5F5] disabled:opacity-40 focus:outline-none focus:border-[#00E676]"
              />
            </div>
          </div>

          {/* Right Eye (OD) */}
          <div className="grid grid-cols-5 font-mono text-xs tabular-nums">
            <div className="p-3 border-r border-[#262626] text-[#737373] font-bold flex items-center">
              OD [RIGHT]
            </div>
            <div className="p-2 border-r border-[#262626]">
              <input
                type="text"
                value={rightSph}
                onChange={(e) => setRightSph(e.target.value)}
                className="w-full bg-[#0A0A0A] border border-[#262626] px-2 py-1.5 text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
              />
            </div>
            <div className="p-2 border-r border-[#262626]">
              <input
                type="text"
                value={rightCyl}
                onChange={(e) => setRightCyl(e.target.value)}
                className="w-full bg-[#0A0A0A] border border-[#262626] px-2 py-1.5 text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
              />
            </div>
            <div className="p-2 border-r border-[#262626]">
              <input
                type="text"
                value={rightAxis}
                onChange={(e) => setRightAxis(e.target.value)}
                className="w-full bg-[#0A0A0A] border border-[#262626] px-2 py-1.5 text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
              />
            </div>
            <div className="p-2">
              <input
                type="text"
                disabled={lensType !== "PROGRESSIVE"}
                value={lensType === "PROGRESSIVE" ? rightAdd : "—"}
                onChange={(e) => setRightAdd(e.target.value)}
                className="w-full bg-[#0A0A0A] border border-[#262626] px-2 py-1.5 text-[#F5F5F5] disabled:opacity-40 focus:outline-none focus:border-[#00E676]"
              />
            </div>
          </div>
        </div>

        {rxErrors.length > 0 && (
          <div className="border-2 border-[#FF3B30] bg-[#111111] px-4 py-3 space-y-1 font-mono text-[11px] uppercase text-[#FF3B30]">
            <div className="font-bold">CLINICAL RX GUARD // BLOCKED PRE-COMMIT</div>
            {rxErrors.map((err) => (
              <div key={err}>• {err}</div>
            ))}
          </div>
        )}

        {publishedBanner && (
          <div className="border border-[#00E676] bg-[#111111] px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.15em] text-[#00E676]">
            {publishedBanner}
          </div>
        )}
      </div>

      {/* Bottom Publish Action */}
      <div className="h-[72px] shrink-0 border-t border-[#1F1F1F] bg-[#111111] px-5 flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
          STEP 1 OF 3 {"//"} STORE HANDOFF
        </span>
        <button
          type="submit"
          className="min-h-[46px] flex items-center gap-2 px-6 py-2.5 bg-[#00E676] text-[#0A0A0A] hover:bg-[#00C864] font-mono text-xs font-bold uppercase tracking-[0.15em] cursor-pointer transition-colors"
        >
          <Send className="w-3.5 h-3.5" />
          <span>PUBLISH RX TO STYLIST →</span>
        </button>
      </div>
    </form>
  );
}
