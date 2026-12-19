"use client";

import React from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { MOCK_ORDERS } from "@/data/mockOrders";

export default function DemoQrPage() {
  return (
    <div className="min-h-screen w-full bg-[#0A0A0A] text-[#F5F5F5] flex flex-col">
      {/* TOP BAR */}
      <header className="h-[48px] border-b border-[#262626] bg-[#111111] px-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#F5F5F5]">
            LENSKART FLOOR-OS // LIVE DEMO QR SHEET
          </span>
          <span className="hidden sm:inline font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
            OPEN ON PHONE &amp; SCAN WITH WEBCAM
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-1.5 px-3 py-1 border border-[#262626] bg-[#0A0A0A] font-mono text-[11px] uppercase tracking-[0.15em] text-[#F5F5F5] hover:border-[#00E676] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>FLOOR HUD</span>
          </Link>

          <Link
            href="/supervisor"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1 border border-[#262626] bg-[#0A0A0A] font-mono text-[11px] uppercase tracking-[0.15em] text-[#F5F5F5] hover:border-[#F5F5F5] transition-colors"
          >
            <span>SUPERVISOR</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

      {/* QR GRID */}
      <main className="flex-1 p-5 sm:p-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 border-t border-l border-[#262626]">
          {MOCK_ORDERS.map((order, idx) => (
            <div
              key={order.orderId}
              className="border-r border-b border-[#262626] bg-[#111111] p-6 flex flex-col items-center justify-between gap-5"
            >
              {/* Card Header */}
              <div className="w-full flex items-center justify-between">
                <span className="font-mono text-base font-bold text-[#00E676] tabular-nums">
                  {order.orderId}
                </span>
                <div className="flex items-center gap-2">
                  {order.priority === "RUSH" && (
                    <span className="px-2 py-0.5 border border-[#FFB300] font-mono text-[10px] font-bold uppercase tracking-[0.15em] text-[#FFB300]">
                      RUSH SLA
                    </span>
                  )}
                  <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
                    [#{idx + 1}]
                  </span>
                </div>
              </div>

              {/* High-contrast white quiet-zone for reliable webcam QR detection */}
              <div className="bg-[#FFFFFF] p-4 border border-[#262626]">
                <QRCodeSVG
                  value={order.orderId}
                  size={180}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#0A0A0A"
                />
              </div>

              {/* Order Metadata */}
              <div className="w-full border-t border-[#262626] pt-4 space-y-1.5 font-mono text-[11px] uppercase tracking-[0.12em]">
                <div className="flex justify-between">
                  <span className="text-[#737373]">FRAME</span>
                  <span className="text-[#F5F5F5]">
                    {order.brand} {"//"} {order.frameType}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#737373]">RX TYPE</span>
                  <span className="text-[#F5F5F5]">{order.rxType ?? "STANDARD"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#737373]">MODE / BIN</span>
                  <span className="text-[#F5F5F5]">
                    {(order.preferredMode ?? "factory").toUpperCase()} {"//"} {order.trayBin}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#737373]">QR PAYLOAD</span>
                  <span className="text-[#00E676]">{order.orderId}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
