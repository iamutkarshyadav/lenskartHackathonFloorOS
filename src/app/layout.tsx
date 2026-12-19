import type { Metadata } from "next";
import { Space_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Lenskart FloorOS — Guided Optical Workstation",
  description:
    "Tablet-first, hands-free guided workstation for Lenskart factory technicians and retail store staff.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${jetbrainsMono.variable} h-full bg-[#0A0A0A] text-[#F5F5F5] antialiased`}
    >
      <body className="min-h-full bg-[#0A0A0A] text-[#F5F5F5] font-sans selection:bg-[#00E676] selection:text-[#0A0A0A]">
        {children}
      </body>
    </html>
  );
}
