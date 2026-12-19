"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, QrCode, ScanLine } from "lucide-react";
import { MOCK_ORDERS, findOrderByCode } from "@/data/mockOrders";
import { OrderPayload } from "@/types/workflow";

interface QrIntakeProps {
  onOrderScanned: (order: OrderPayload) => void;
  readyForPickupOrders?: OrderPayload[];
  showPickupQueue?: boolean;
}

export function QrIntake({
  onOrderScanned,
  readyForPickupOrders = [],
  showPickupQueue = false,
}: QrIntakeProps) {
  const scannerRegionId = "lenskart-qr-reader";
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lastRawScan, setLastRawScan] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);

  const scannerRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
  } | null>(null);
  const onOrderScannedRef = useRef(onOrderScanned);

  useEffect(() => {
    onOrderScannedRef.current = onOrderScanned;
  }, [onOrderScanned]);

  // Instant Dev Hotkeys: press 1-6 to load corresponding mock order
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }
      const index = Number(e.key) - 1;
      if (index >= 0 && index < MOCK_ORDERS.length) {
        e.preventDefault();
        onOrderScannedRef.current(MOCK_ORDERS[index]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!cameraActive) return;

    let cancelled = false;

    async function startScanner() {
      setCameraError(null);
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;

        const html5QrCode = new Html5Qrcode(scannerRegionId);
        scannerRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: { width: 220, height: 220 },
          },
          (decodedText) => {
            setLastRawScan(decodedText);
            const matched = findOrderByCode(decodedText);
            if (matched) {
              html5QrCode
                .stop()
                .then(() => html5QrCode.clear())
                .catch(() => {});
              setCameraActive(false);
              onOrderScannedRef.current(matched);
            }
          },
          () => {
            // Ignore per-frame decode misses
          }
        );
      } catch (err) {
        if (!cancelled) {
          setCameraActive(false);
          setCameraError(
            err instanceof Error
              ? err.message
              : "Webcam unavailable. Use SIMULATE SCAN or keys [1-6]."
          );
        }
      }
    }

    startScanner();

    return () => {
      cancelled = true;
      const instance = scannerRef.current;
      if (instance) {
        instance
          .stop()
          .then(() => instance.clear())
          .catch(() => {});
        scannerRef.current = null;
      }
    };
  }, [cameraActive]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const matched = findOrderByCode(manualCode);
    if (!matched) {
      setManualError(`NO MATCH FOR "${manualCode.trim().toUpperCase() || "EMPTY"}"`);
      return;
    }
    setManualError(null);
    setManualCode("");
    onOrderScanned(matched);
  };

  return (
    <div className="w-full h-full cad-dot-grid flex flex-col justify-between select-none overflow-y-auto">
      {/* Header strip */}
      <div className="px-5 pt-4 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
        <span className="flex items-center gap-2">
          <QrCode className="w-3.5 h-3.5 text-[#00E676]" />
          {showPickupQueue
            ? "STORE_DISPENSER // PICKUP & HANDOVER QUEUE"
            : "TRAY_INTAKE // QR_OPTICAL_SCANNER"}
        </span>
        <Link
          href="/demo-qr"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-[#F5F5F5] hover:text-[#00E676] transition-colors"
        >
          <span>DEMO QR SHEET</span>
          <ArrowUpRight className="w-3 h-3" />
        </Link>
      </div>

      {/* Ready For Pickup Queue (Prominent at top in Store Dispenser Mode) */}
      {showPickupQueue && (
        <div className="mx-5 mt-3 border border-[#00E676] bg-[#111111] px-4 py-3 shrink-0">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.15em] text-[#00E676] mb-2">
            <span>READY FOR PICKUP // DISPATCHED FROM FACTORY</span>
            <span>{readyForPickupOrders.length} READY</span>
          </div>
          {readyForPickupOrders.length === 0 ? (
            <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#737373] py-2">
              NO FACTORY-DISPATCHED UNITS YET — COMPLETE A FACTORY ORDER OR LOAD A MOCK TRAY BELOW.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {readyForPickupOrders.slice(0, 6).map((order) => (
                <button
                  key={order.orderId}
                  type="button"
                  onClick={() => onOrderScanned(order)}
                  className="border border-[#00E676] bg-[#0A0A0A] hover:bg-[#00E676] hover:text-[#0A0A0A] text-[#F5F5F5] p-3 text-left cursor-pointer transition-colors"
                >
                  <div className="font-mono text-xs font-bold tabular-nums">
                    {order.orderId}
                  </div>
                  <div className="font-mono text-[9px] uppercase truncate">
                    {order.brand} • {order.dispatchBin.code}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Scanner Viewport */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-3 gap-3 min-h-0">
        <div className="relative w-full max-w-[260px] lg:max-w-[290px] aspect-square border border-[#262626] bg-[#111111] flex flex-col items-center justify-center overflow-hidden">
          {/* Corner Brackets */}
          <div className="pointer-events-none absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-[#00E676]" />
          <div className="pointer-events-none absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-[#00E676]" />
          <div className="pointer-events-none absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-[#00E676]" />
          <div className="pointer-events-none absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-[#00E676]" />

          <div
            id={scannerRegionId}
            className={cameraActive ? "w-full h-full" : "hidden"}
          />

          {!cameraActive && (
            <div className="flex flex-col items-center text-center px-5 gap-3">
              <ScanLine className="w-8 h-8 text-[#737373]" strokeWidth={1.5} />
              <div className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
                ALIGN TRAY QR CODE INSIDE RETICLE
              </div>
              <button
                type="button"
                onClick={() => setCameraActive(true)}
                className="px-4 py-2 border border-[#00E676] text-[#00E676] font-mono text-[11px] uppercase tracking-[0.15em] hover:bg-[#00E676] hover:text-[#0A0A0A] transition-colors cursor-pointer"
              >
                ENABLE WEBCAM SCANNER
              </button>
              {cameraError && (
                <p className="font-mono text-[10px] text-[#FFB300] uppercase tracking-[0.1em]">
                  {cameraError}
                </p>
              )}
              {lastRawScan && (
                <p className="font-mono text-[10px] text-[#737373]">
                  UNMATCHED QR: {lastRawScan}
                </p>
              )}
            </div>
          )}
        </div>

        {cameraActive && (
          <button
            type="button"
            onClick={() => setCameraActive(false)}
            className="px-3 py-1 border border-[#262626] bg-[#111111] font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
          >
            STOP CAMERA
          </button>
        )}

        {/* Manual Entry Fallback */}
        <form
          onSubmit={handleManualSubmit}
          className="w-full max-w-[420px] flex border border-[#262626] bg-[#111111]"
        >
          <input
            type="text"
            value={manualCode}
            onChange={(e) => {
              setManualCode(e.target.value);
              if (manualError) setManualError(null);
            }}
            placeholder="MANUAL ORDER ID (E.G. LK-8842)"
            aria-label="Manual Order ID"
            className="flex-1 min-h-[44px] bg-transparent px-3.5 py-2.5 font-mono text-xs uppercase text-[#F5F5F5] placeholder:text-[#525252] focus:outline-none"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 py-2.5 border-l border-[#262626] bg-[#0A0A0A] font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] transition-colors cursor-pointer"
          >
            LOAD
          </button>
        </form>
        {manualError && (
          <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#FFB300]">
            {manualError}
          </div>
        )}
      </div>

      {/* Simulate Scan Dock (6 orders, hotkeys 1-6) */}
      <div className="border-t border-[#262626] bg-[#111111] p-4 shrink-0">
        <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373] mb-2.5">
          <span>SIMULATE SCAN // CLICK OR PRESS KEYS [1–6]</span>
          <span>6 MOCK TRAYS</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {MOCK_ORDERS.map((order, idx) => (
            <button
              key={order.orderId}
              type="button"
              onClick={() => onOrderScanned(order)}
              className="border border-[#262626] bg-[#0A0A0A] hover:border-[#00E676] p-3 text-left transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-xs font-bold text-[#F5F5F5] group-hover:text-[#00E676] tabular-nums">
                  {order.orderId}
                </span>
                <div className="flex items-center gap-1">
                  {order.priority === "RUSH" && (
                    <span className="font-mono text-[9px] font-bold uppercase px-1 border border-[#FFB300] text-[#FFB300]">
                      RUSH
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-[#525252]">
                    [{idx + 1}]
                  </span>
                </div>
              </div>
              <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#737373] truncate mt-1">
                {order.brand} • {order.frameType}
              </div>
              <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#525252] truncate mt-0.5">
                {order.rxType ?? "RX"} {"//"} {(order.preferredMode ?? "factory").toUpperCase()}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
