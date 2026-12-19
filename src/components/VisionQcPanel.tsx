"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { OrderPayload, QcResult } from "@/types/workflow";
import { AiTraceRecord, appendStoredAiTrace } from "@/lib/aiTrace";
import { broadcastFloorMessage } from "@/lib/broadcast";

interface VisionQcPanelProps {
  order: OrderPayload;
  triggerSignal: number;
  customPrompt?: string;
  onQcComplete: (result: QcResult) => void;
}

export function VisionQcPanel({
  order,
  triggerSignal,
  customPrompt,
  onQcComplete,
}: VisionQcPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [result, setResult] = useState<QcResult | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const onQcCompleteRef = useRef(onQcComplete);
  useEffect(() => {
    onQcCompleteRef.current = onQcComplete;
  }, [onQcComplete]);

  // Start live webcam feed
  useEffect(() => {
    let active = true;
    async function initCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraReady(true);
      } catch (err) {
        if (active) {
          setCameraError(
            err instanceof Error
              ? err.message
              : "Camera access denied. Use Shift+P (PASS) or Shift+F (FAIL)."
          );
        }
      }
    }

    initCamera();

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const captureAndVerify = useCallback(async () => {
    if (isVerifying) return;
    setIsVerifying(true);
    setApiError(null);

    try {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas) throw new Error("Canvas unavailable");

      const width = video && video.videoWidth > 0 ? video.videoWidth : 640;
      const height = video && video.videoHeight > 0 ? video.videoHeight : 480;
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("2D context unavailable");

      if (video && cameraReady) {
        ctx.drawImage(video, 0, 0, width, height);
      } else {
        ctx.fillStyle = "#111111";
        ctx.fillRect(0, 0, width, height);
      }

      const imageBase64 = canvas.toDataURL("image/jpeg", 0.82);

      const res = await fetch("/api/qc-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64,
          orderId: order.orderId,
          frameType: `${order.brand} ${order.frameType}`,
          customPrompt,
        }),
      });

      const data = (await res.json()) as {
        passed?: boolean;
        confidence?: number;
        detectedIssues?: string[];
        nextInstruction?: string;
        error?: string;
        _trace?: AiTraceRecord;
      };
      if (data._trace) {
        appendStoredAiTrace(data._trace);
        broadcastFloorMessage({ type: "AI_TRACE_LOGGED", payload: data._trace });
      }
      if (!res.ok) {
        throw new Error(data.error || "Vision QC API error");
      }

      const qcResult: QcResult = {
        passed: Boolean(data.passed),
        confidence: Number(data.confidence ?? 0.9),
        detectedIssues: Array.isArray(data.detectedIssues)
          ? data.detectedIssues
          : [],
        nextInstruction:
          data.nextInstruction ||
          (data.passed
            ? "Proceed to Dispatch Bin"
            : "Route unit to Quarantine Red Bin"),
      };

      setResult(qcResult);
      onQcCompleteRef.current(qcResult);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : "QC failed. Use Shift+P or Shift+F fail-safe."
      );
    } finally {
      setIsVerifying(false);
    }
  }, [cameraReady, customPrompt, isVerifying, order.brand, order.frameType, order.orderId]);

  // Trigger capture when parent increments triggerSignal (e.g., voice "verify")
  const prevSignalRef = useRef(triggerSignal);
  useEffect(() => {
    if (triggerSignal !== prevSignalRef.current) {
      prevSignalRef.current = triggerSignal;
      captureAndVerify();
    }
  }, [triggerSignal, captureAndVerify]);

  // Hidden Stage Fail-Safe: Shift+P (PASS) / Shift+F (FAIL)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!e.shiftKey) return;
      const key = e.key.toUpperCase();
      if (key === "P") {
        e.preventDefault();
        const simPass: QcResult = {
          passed: true,
          confidence: 0.98,
          detectedIssues: [],
          nextInstruction: `Lenses seated cleanly. Dispatch ${order.orderId} to ${order.trayBin}.`,
          simulated: true,
        };
        setApiError(null);
        setResult(simPass);
        onQcCompleteRef.current(simPass);
      } else if (key === "F") {
        e.preventDefault();
        const simFail: QcResult = {
          passed: false,
          confidence: 0.94,
          detectedIssues: ["Left lens misalignment detected"],
          nextInstruction: "Route frame to Quarantine Red Bin for re-edging.",
          simulated: true,
        };
        setApiError(null);
        setResult(simFail);
        onQcCompleteRef.current(simFail);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [order.orderId, order.trayBin]);

  return (
    <div className="w-full h-full bg-[#0A0A0A] flex flex-col justify-between select-none">
      {/* Header strip */}
      <div className="px-5 pt-4 pb-3 border-b border-[#262626] flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
        <span className="flex items-center gap-2 text-[#F5F5F5]">
          <Camera className="w-3.5 h-3.5 text-[#00E676]" />
          VISION_QC // GEMINI-2.5-FLASH
        </span>
        <span>
          {isVerifying
            ? "ANALYZING_FRAME..."
            : result
            ? result.passed
              ? "QC_PASS"
              : "QC_FAIL"
            : "LIVE_OPTICAL_FEED"}
        </span>
      </div>

      {/* Live Video Feed with Technical Corner Brackets */}
      <div className="flex-1 p-5 flex flex-col items-center justify-center gap-4 overflow-hidden">
        <div className="relative w-full max-w-[520px] aspect-video border border-[#262626] bg-[#111111] overflow-hidden flex items-center justify-center">
          {/* Corner Brackets */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 w-5 h-5 border-t-2 border-l-2 border-[#00E676] z-10" />
          <div className="pointer-events-none absolute top-2.5 right-2.5 w-5 h-5 border-t-2 border-r-2 border-[#00E676] z-10" />
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 w-5 h-5 border-b-2 border-l-2 border-[#00E676] z-10" />
          <div className="pointer-events-none absolute bottom-2.5 right-2.5 w-5 h-5 border-b-2 border-r-2 border-[#00E676] z-10" />

          {/* Center alignment cross */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
            <div className="w-8 h-[1px] bg-[#00E676]/40" />
            <div className="absolute h-8 w-[1px] bg-[#00E676]/40" />
          </div>

          <video
            ref={videoRef}
            muted
            playsInline
            className="w-full h-full object-cover"
          />
          <canvas ref={canvasRef} className="hidden" />

          {!cameraReady && (
            <div className="absolute inset-0 bg-[#111111] flex flex-col items-center justify-center p-6 text-center gap-2">
              <div className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
                {cameraError ?? "INITIALIZING OPTICAL CAMERA..."}
              </div>
            </div>
          )}
        </div>

        {/* QC Result Banner */}
        {result && (
          <div
            className={`w-full max-w-[520px] border p-3 font-mono text-xs ${
              result.passed
                ? "border-[#00E676] bg-[#111111] text-[#00E676]"
                : "border-[#FF3B30] bg-[#111111] text-[#FF3B30]"
            }`}
          >
            <div className="flex items-center justify-between uppercase tracking-[0.15em] text-[11px] font-bold">
              <span>
                {result.passed ? "QC VERIFICATION: PASS" : "QC VERIFICATION: FAIL"}
              </span>
              <span className="tabular-nums">
                CONF: {Math.round(result.confidence * 100)}%
              </span>
            </div>
            {result.detectedIssues.length > 0 && (
              <div className="mt-1.5 text-[#F5F5F5]">
                ISSUES: {result.detectedIssues.join(" | ")}
              </div>
            )}
            <div className="mt-1 text-[#737373] text-[11px]">
              NEXT: {result.nextInstruction}
            </div>
          </div>
        )}

        {apiError && (
          <div className="w-full max-w-[520px] border border-[#FFB300] bg-[#111111] p-3 font-mono text-[11px] text-[#FFB300] uppercase tracking-[0.1em]">
            {apiError}
          </div>
        )}
      </div>

      {/* Bottom Capture Bar */}
      <div className="h-14 border-t border-[#262626] bg-[#111111] px-4 flex items-center justify-between gap-4">
        <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
          VOICE: &quot;VERIFY&quot; // FAILSAFE: [SHIFT+P / SHIFT+F]
        </span>
        <button
          type="button"
          onClick={captureAndVerify}
          disabled={isVerifying}
          className="px-5 py-2 bg-[#00E676] text-[#0A0A0A] font-mono text-xs font-bold uppercase tracking-[0.15em] disabled:opacity-50 cursor-pointer"
        >
          {isVerifying ? "VERIFYING..." : "CAPTURE & VERIFY"}
        </button>
      </div>
    </div>
  );
}
