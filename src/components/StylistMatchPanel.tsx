"use client";

import React, { useEffect, useState } from "react";
import { MapPin, CheckSquare } from "lucide-react";
import { CustomerToken, OrderPayload } from "@/types/workflow";
import {
  STORE_FRAME_CATALOG,
  StoreFrameItem,
  evaluateRxCompatibility,
  getLensUpgradeCue,
} from "@/data/storeCatalog";
import { resolveStoreNextStep } from "@/lib/floorEngine";

interface StylistMatchPanelProps {
  tokens: CustomerToken[];
  activeToken: CustomerToken | null;
  onSelectToken: (token: CustomerToken) => void;
  onLockFrameToOrder: (token: CustomerToken, frame: StoreFrameItem) => void;
}

export function StylistMatchPanel({
  tokens,
  activeToken,
  onSelectToken,
  onLockFrameToOrder,
}: StylistMatchPanelProps) {
  const [selectedFrameId, setSelectedFrameId] = useState<string>(
    STORE_FRAME_CATALOG[0].frameId
  );
  const [goldBogoApplied, setGoldBogoApplied] = useState<boolean>(true);

  useEffect(() => {
    if (!activeToken && tokens.length > 0) {
      onSelectToken(tokens[0]);
    }
  }, [activeToken, onSelectToken, tokens]);

  const selectedFrame =
    STORE_FRAME_CATALOG.find((f) => f.frameId === selectedFrameId) ??
    STORE_FRAME_CATALOG[0];
  const stockResolution = activeToken
    ? resolveStoreNextStep(activeToken, STORE_FRAME_CATALOG, selectedFrame.frameId)
    : null;

  return (
    <div className="w-full h-full bg-[#0A0A0A] flex flex-col justify-between select-none overflow-hidden">
      {/* Header strip */}
      <div className="px-5 pt-4 pb-3 border-b border-[#262626] flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
        <span className="flex items-center gap-2 text-[#F5F5F5]">
          <MapPin className="w-3.5 h-3.5 text-[#00E676]" />
          STYLIST // SHELF LOCATOR &amp; RX-SAFE MATCH
        </span>
        <span>QUEUE: {tokens.length} TOKENS</span>
      </div>

      {/* Main Split Content */}
      <div className="flex-1 p-5 flex flex-col gap-4 overflow-y-auto min-h-0">
        {/* Incoming Optometrist / Walk-in Token Queue */}
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373] mb-2">
            INCOMING CUSTOMER TOKENS (OPTOMETRIST HANDOFF + WALK-IN)
          </div>
          <div className="grid grid-cols-3 gap-2">
            {tokens.slice(0, 6).map((t) => {
              const isSelected = activeToken?.tokenId === t.tokenId;
              return (
                <button
                  key={t.tokenId}
                  type="button"
                  onClick={() => onSelectToken(t)}
                  className={`border p-2.5 text-left cursor-pointer transition-colors ${
                    isSelected
                      ? "border-[#00E676] bg-[#161616]"
                      : "border-[#262626] bg-[#111111] hover:border-[#737373]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[#F5F5F5] tabular-nums">
                      {t.tokenId}
                    </span>
                    <span
                      className={`font-mono text-[9px] uppercase px-1 border ${
                        t.source === "optometrist"
                          ? "border-[#00E676] text-[#00E676]"
                          : "border-[#262626] text-[#737373]"
                      }`}
                    >
                      {t.source === "optometrist" ? "OPTO RX" : "WALK-IN"}
                    </span>
                  </div>
                  <div className="font-mono text-[10px] text-[#737373] truncate mt-1">
                    {t.customerName}
                  </div>
                  <div className="font-mono text-[10px] text-[#F5F5F5] tabular-nums mt-0.5">
                    L {t.rx.left.sph} / R {t.rx.right.sph}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Token Lens Upgrade & Out-of-Stock Substitution Cue */}
        {activeToken && stockResolution ? (
          <div className="space-y-2">
            <div className="border border-[#FFB300] bg-[#111111] px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[#FFB300]">
              LENS CUE [{activeToken.tokenId}]: {getLensUpgradeCue(activeToken)}
            </div>
            {(!stockResolution.isAvailable || !stockResolution.isRxCompatible) &&
              stockResolution.recommendedSubstitute && (
                <div className="border border-[#00E676] bg-[#111111] px-4 py-2.5 flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[#00E676]">
                  <span>{stockResolution.nextStepInstruction}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedFrameId(
                        stockResolution.recommendedSubstitute!.frameId
                      )
                    }
                    className="px-2.5 py-1 bg-[#00E676] text-[#0A0A0A] font-bold text-[10px] cursor-pointer shrink-0"
                  >
                    SWITCH TO SUBSTITUTE
                  </button>
                </div>
              )}
          </div>
        ) : (
          <div className="border border-[#262626] bg-[#111111] px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[#737373]">
            SELECT A CUSTOMER TOKEN ABOVE TO COMPUTE RX-SAFE FRAME MATCHES
          </div>
        )}

        {/* Shelf Locator & Compatibility Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {STORE_FRAME_CATALOG.map((frame) => {
            const compat = activeToken
              ? evaluateRxCompatibility(activeToken, frame)
              : { compatible: true, note: "SELECT TOKEN TO VERIFY RX FIT" };
            const isPicked = selectedFrameId === frame.frameId;

            return (
              <button
                key={frame.frameId}
                type="button"
                onClick={() => setSelectedFrameId(frame.frameId)}
                className={`border p-4 text-left cursor-pointer transition-colors ${
                  isPicked
                    ? "border-[#00E676] bg-[#161616]"
                    : "border-[#1F1F1F] bg-[#111111] hover:border-[#52525B]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-[#00E676] tracking-[0.12em]">
                    {frame.rackLocation}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 border font-mono text-[9px] font-bold uppercase ${
                      frame.stockCount <= 0
                        ? "border-[#FF3B30]/70 text-[#FF3B30]"
                        : compat.compatible
                        ? "border-[#00E676]/60 text-[#00E676]"
                        : "border-[#FF3B30]/70 text-[#FF3B30]"
                    }`}
                  >
                    {frame.stockCount <= 0
                      ? "OUT OF STOCK"
                      : compat.compatible
                      ? `✓ RX-SAFE (${frame.stockCount})`
                      : "✕ INCOMPATIBLE"}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-2 mt-1.5">
                  <div className="font-sans text-sm font-bold text-[#F5F5F5]">
                    {frame.brand} — {frame.model}
                  </div>
                  <span className="font-mono text-[11px] text-[#A1A1AA] tabular-nums shrink-0">
                    ₹{frame.priceInr}
                  </span>
                </div>
                <div className="font-mono text-[10px] uppercase text-[#737373] mt-0.5">
                  {frame.frameType} • {frame.color}
                </div>

                <div
                  className={`mt-2.5 pt-2 border-t border-[#1F1F1F] font-mono text-[10px] uppercase tracking-[0.06em] ${
                    compat.compatible ? "text-[#A1A1AA]" : "text-[#FF3B30]"
                  }`}
                >
                  {compat.note}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Gold / BOGO & Itemized Lens Bundle Strip */}
      {activeToken && stockResolution && (
        <div className="border-t border-[#1F1F1F] bg-[#0D0D0D] px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.1em] shrink-0">
          <div className="flex flex-wrap items-center gap-2 text-[#A1A1AA]">
            <button
              type="button"
              onClick={() => setGoldBogoApplied((v) => !v)}
              className={`px-2 py-0.5 border font-bold cursor-pointer ${
                goldBogoApplied
                  ? "border-[#FFB300] bg-[#FFB300] text-[#0A0A0A]"
                  : "border-[#262626] text-[#737373]"
              }`}
            >
              {goldBogoApplied ? "GOLD BOGO: ON" : "GOLD BOGO: OFF"}
            </button>
            <span className="tabular-nums">
              FRAME ₹{stockResolution.pricingQuote.frameInr} + LENS ₹
              {stockResolution.pricingQuote.lensInr}
              {goldBogoApplied
                ? ` + GOLD ₹${stockResolution.pricingQuote.goldMembershipInr}`
                : ""}
            </span>
          </div>
          <div className="flex items-center gap-2 tabular-nums">
            {goldBogoApplied && (
              <span className="text-[#00E676]">
                2ND PAIR FREE (SAVE ₹{stockResolution.pricingQuote.bogoSavingsInr})
              </span>
            )}
            <span className="text-[#F5F5F5] font-bold">
              TOTAL ₹
              {goldBogoApplied
                ? stockResolution.pricingQuote.totalWithGoldInr
                : stockResolution.pricingQuote.totalStandardInr}
            </span>
          </div>
        </div>
      )}

      {/* Bottom Lock Frame Dock */}
      <div className="h-[72px] shrink-0 border-t border-[#1F1F1F] bg-[#111111] px-5 flex items-center justify-between gap-3">
        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA] truncate">
          {selectedFrame.rackLocation} {"//"} {selectedFrame.model}
        </span>
        <button
          type="button"
          disabled={!activeToken}
          onClick={() => {
            if (activeToken) onLockFrameToOrder(activeToken, selectedFrame);
          }}
          className="min-h-[46px] flex items-center gap-2 px-5 py-2.5 bg-[#00E676] text-[#0A0A0A] disabled:opacity-30 font-mono text-xs font-bold uppercase tracking-[0.14em] cursor-pointer hover:bg-[#00C864] transition-colors shrink-0"
        >
          <CheckSquare className="w-3.5 h-3.5" />
          <span>LOCK FRAME &amp; SEND TO DISPENSER →</span>
        </button>
      </div>
    </div>
  );
}

export function buildOrderFromStylistLock(
  token: CustomerToken,
  frame: StoreFrameItem
): OrderPayload {
  const orderId = token.tokenId.replace("TKN", "LK");
  const numPart = orderId.replace(/\D/g, "") || "201";
  return {
    orderId,
    brand: frame.brand,
    model: frame.model,
    frameType: frame.frameType,
    material: frame.frameType,
    color: frame.color,
    trayBin: frame.rackLocation,
    slaTargetSec: 90,
    priority: "STANDARD",
    preferredMode: "store",
    rxType: token.lensType,
    expectedBarcodes: {
      leftLens: `LNS-L-${numPart}`,
      rightLens: `LNS-R-${numPart}`,
      awb: `AWB-BD-${numPart}`,
    },
    dispatchBin: {
      code: "BIN C4",
      carrier: "STANDARD COURIER",
    },
    customerPhoneLast4: numPart.slice(-4).padStart(4, "0"),
    rx: token.rx,
  };
}
