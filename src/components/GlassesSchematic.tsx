"use client";

import React from "react";
import { TargetPart } from "@/types/workflow";

interface GlassesSchematicProps {
  activePart: TargetPart;
  status: "active" | "pass" | "defect";
  telemetryLabel?: string;
  orderId?: string;
}

export function GlassesSchematic({
  activePart,
  status,
  telemetryLabel = "PART: LEFT_LENS // TOL: ±0.1MM",
  orderId,
}: GlassesSchematicProps) {
  const signalColor = status === "defect" ? "#FF3B30" : "#00E676";

  const isActive = (part: TargetPart) =>
    activePart === "all" || activePart === part;

  const partStroke = (part: TargetPart) =>
    isActive(part) ? signalColor : "#525252";

  const partFill = (part: TargetPart) =>
    isActive(part) ? signalColor : "transparent";

  return (
    <div className="relative w-full h-full cad-dot-grid flex flex-col justify-between select-none overflow-hidden">
      {/* Technical Corner Crosshair Registration Marks (+) */}
      <div className="pointer-events-none absolute top-3 left-3 font-mono text-[14px] leading-none text-[#404040]">
        +
      </div>
      <div className="pointer-events-none absolute top-3 right-3 font-mono text-[14px] leading-none text-[#404040]">
        +
      </div>
      <div className="pointer-events-none absolute bottom-11 left-3 font-mono text-[14px] leading-none text-[#404040]">
        +
      </div>
      <div className="pointer-events-none absolute bottom-11 right-3 font-mono text-[14px] leading-none text-[#404040]">
        +
      </div>

      {/* Top-Left Blueprint Metadata */}
      <div className="flex items-center justify-between px-5 pt-4 font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
        <span>CAD // OPTICAL_CHASSIS_REV4</span>
        <span>
          {orderId ? `UNIT: ${orderId}` : "STATUS: STANDBY"}
        </span>
      </div>

      {/* Center Technical CAD SVG */}
      <div className="flex-1 flex items-center justify-center p-6">
        <svg
          viewBox="0 0 640 300"
          className="w-full max-w-[560px] h-auto"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="Optical frame technical CAD schematic"
        >
          {/* Datum reference axis lines */}
          <line
            x1="40"
            y1="150"
            x2="600"
            y2="150"
            stroke="#1F1F1F"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <line
            x1="320"
            y1="30"
            x2="320"
            y2="270"
            stroke="#1F1F1F"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          {/* Dimension callout top */}
          <line x1="120" y1="48" x2="520" y2="48" stroke="#2A2A2A" strokeWidth="1" />
          <line x1="120" y1="43" x2="120" y2="53" stroke="#2A2A2A" strokeWidth="1" />
          <line x1="520" y1="43" x2="520" y2="53" stroke="#2A2A2A" strokeWidth="1" />
          <text
            x="320"
            y="42"
            textAnchor="middle"
            fill="#525252"
            fontSize="10"
            fontFamily="var(--font-jetbrains-mono), monospace"
            letterSpacing="2"
          >
            FRAME_SPAN // 138.0 MM
          </text>

          {/* Left Temple Arm (viewer's left = wearer's right or anatomical left; labeled clearly) */}
          <g>
            <path
              d="M 105 112 L 42 126 L 34 148"
              stroke={partStroke("hinges")}
              strokeWidth="1.5"
              strokeLinecap="square"
            />
            {/* Left Hinge Block */}
            <rect
              x="100"
              y="106"
              width="18"
              height="14"
              stroke={partStroke("hinges")}
              strokeWidth="1.5"
              fill={partFill("hinges")}
              className={isActive("hinges") ? "animate-schematic-pulse" : ""}
            />
            <circle cx="109" cy="113" r="2" fill="#0A0A0A" stroke={partStroke("hinges")} strokeWidth="1" />
          </g>

          {/* Right Temple Arm */}
          <g>
            <path
              d="M 535 112 L 598 126 L 606 148"
              stroke={partStroke("hinges")}
              strokeWidth="1.5"
              strokeLinecap="square"
            />
            {/* Right Hinge Block */}
            <rect
              x="522"
              y="106"
              width="18"
              height="14"
              stroke={partStroke("hinges")}
              strokeWidth="1.5"
              fill={partFill("hinges")}
              className={isActive("hinges") ? "animate-schematic-pulse" : ""}
            />
            <circle cx="531" cy="113" r="2" fill="#0A0A0A" stroke={partStroke("hinges")} strokeWidth="1" />
          </g>

          {/* Left Lens Rim & Optical Aperture */}
          <g>
            {/* Outer Rim */}
            <path
              d="M 118 100 L 278 100 L 284 128 L 272 204 L 246 218 L 146 218 L 122 198 L 114 130 Z"
              stroke={partStroke("left_lens")}
              strokeWidth="1.5"
              fill={partFill("left_lens")}
              className={isActive("left_lens") ? "animate-schematic-pulse" : ""}
            />
            {/* Inner Bevel Line */}
            <path
              d="M 128 110 L 268 110 L 273 132 L 262 195 L 242 207 L 152 207 L 132 190 L 125 134 Z"
              stroke={isActive("left_lens") ? signalColor : "#303030"}
              strokeWidth="1"
              fill="none"
            />
            {/* Optical Center Crosshair */}
            <line x1="192" y1="158" x2="206" y2="158" stroke={partStroke("left_lens")} strokeWidth="1" />
            <line x1="199" y1="151" x2="199" y2="165" stroke={partStroke("left_lens")} strokeWidth="1" />
            <text
              x="199"
              y="240"
              textAnchor="middle"
              fill={isActive("left_lens") ? signalColor : "#525252"}
              fontSize="10"
              fontFamily="var(--font-jetbrains-mono), monospace"
              letterSpacing="1.5"
            >
              L_OC [OS]
            </text>
          </g>

          {/* Nose Bridge & Pads */}
          <g>
            <path
              d="M 278 114 Q 320 96 362 114 L 358 130 Q 320 116 282 130 Z"
              stroke={partStroke("bridge")}
              strokeWidth="1.5"
              fill={partFill("bridge")}
              className={isActive("bridge") ? "animate-schematic-pulse" : ""}
            />
            {/* Nose Pads */}
            <rect
              x="284"
              y="138"
              width="8"
              height="24"
              stroke={partStroke("bridge")}
              strokeWidth="1.5"
              fill={partFill("bridge")}
              className={isActive("bridge") ? "animate-schematic-pulse" : ""}
            />
            <rect
              x="348"
              y="138"
              width="8"
              height="24"
              stroke={partStroke("bridge")}
              strokeWidth="1.5"
              fill={partFill("bridge")}
              className={isActive("bridge") ? "animate-schematic-pulse" : ""}
            />
            <text
              x="320"
              y="186"
              textAnchor="middle"
              fill={isActive("bridge") ? signalColor : "#525252"}
              fontSize="9"
              fontFamily="var(--font-jetbrains-mono), monospace"
              letterSpacing="1.5"
            >
              BRIDGE
            </text>
          </g>

          {/* Right Lens Rim & Optical Aperture */}
          <g>
            {/* Outer Rim */}
            <path
              d="M 362 100 L 522 100 L 526 130 L 518 198 L 494 218 L 394 218 L 368 204 L 356 128 Z"
              stroke={partStroke("right_lens")}
              strokeWidth="1.5"
              fill={partFill("right_lens")}
              className={isActive("right_lens") ? "animate-schematic-pulse" : ""}
            />
            {/* Inner Bevel Line */}
            <path
              d="M 372 110 L 512 110 L 515 134 L 508 190 L 488 207 L 398 207 L 378 195 L 367 132 Z"
              stroke={isActive("right_lens") ? signalColor : "#303030"}
              strokeWidth="1"
              fill="none"
            />
            {/* Optical Center Crosshair */}
            <line x1="434" y1="158" x2="448" y2="158" stroke={partStroke("right_lens")} strokeWidth="1" />
            <line x1="441" y1="151" x2="441" y2="165" stroke={partStroke("right_lens")} strokeWidth="1" />
            <text
              x="441"
              y="240"
              textAnchor="middle"
              fill={isActive("right_lens") ? signalColor : "#525252"}
              fontSize="10"
              fontFamily="var(--font-jetbrains-mono), monospace"
              letterSpacing="1.5"
            >
              R_OC [OD]
            </text>
          </g>
        </svg>
      </div>

      {/* Bottom Telemetry Strip */}
      <div className="h-9 border-t border-[#262626] bg-[#111111] px-4 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em]">
        <span className={status === "defect" ? "text-[#FF3B30]" : "text-[#F5F5F5]"}>
          {telemetryLabel}
        </span>
        <span
          className={
            status === "defect"
              ? "text-[#FF3B30]"
              : status === "pass"
              ? "text-[#00E676]"
              : "text-[#737373]"
          }
        >
          {status === "defect"
            ? "STATE: QUARANTINE"
            : status === "pass"
            ? "STATE: VERIFIED"
            : "STATE: ACTIVE_STEP"}
        </span>
      </div>
    </div>
  );
}
