export type SfxTone = "chirp" | "buzz" | "chime" | "alert";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number
) {
  const start = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

/**
 * Zero-dependency Web Audio synthesizer for industrial hardware feedback.
 */
export function playSfx(tone: SfxTone, enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (tone === "chirp") {
      // Valid scan / MARK DONE: crisp high chirp
      scheduleTone(ctx, 1320, 0, 0.075, "square", 0.06);
      scheduleTone(ctx, 1760, 0.06, 0.08, "sine", 0.08);
    } else if (tone === "buzz") {
      // Red Mismatch Lock / Threshold Breach: low double-buzz
      scheduleTone(ctx, 165, 0, 0.12, "sawtooth", 0.09);
      scheduleTone(ctx, 145, 0.16, 0.16, "sawtooth", 0.09);
    } else if (tone === "chime") {
      // Vision QC Pass / Supervisor Override Granted: clean two-tone chime
      scheduleTone(ctx, 880, 0, 0.11, "triangle", 0.09);
      scheduleTone(ctx, 1318.5, 0.11, 0.18, "triangle", 0.09);
    } else if (tone === "alert") {
      // NOT DONE / Hold Directive: muted alert tone
      scheduleTone(ctx, 392, 0, 0.15, "triangle", 0.07);
    }
  } catch {
    // Fail silently if browser blocks audio
  }
}
