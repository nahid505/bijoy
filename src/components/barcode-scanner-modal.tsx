"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useT } from "./lang";

/** A short beep and a buzz; both are best effort (some phones block one or the other). */
export function feedback(ok: boolean) {
  try {
    navigator.vibrate?.(ok ? 80 : [60, 40, 60]);
  } catch { /* not supported */ }
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = ok ? 1100 : 300;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.12 : 0.25));
    osc.onended = () => void ctx.close();
  } catch { /* not supported */ }
}

export interface ScanResult { ok: boolean; message: string }

/** Resolves when the previous scanner has released the camera; a new one waits for it. */
let cameraReleased: Promise<unknown> = Promise.resolve();

/**
 * Camera scanner for barcodes and QR codes (back camera). It stays open so several items can be scanned one after another;
 * the same code is ignored for a moment so one scan does not add the item twice. `onScan` returns what to show.
 */
export function BarcodeScannerView({ onScan, cooldownMs = 3000, height, showStatus = true }: { onScan: (code: string) => Promise<ScanResult>; cooldownMs?: number; /** fixed height in px (inline layouts); the video is cropped to fill it */ height?: number; showStatus?: boolean }) {
  const t = useT();
  const [status, setStatus] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);
  const [detail, setDetail] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const regionId = useId().replace(/:/g, "") + "-scan";
  const handler = useRef(onScan);
  handler.current = onScan;

  useEffect(() => {
    // The scanner library calls video.play() without handling it; closing the modal while the video is starting
    // makes the browser reject that call (AbortError). It is harmless, so swallow it while the modal is in use.
    const nativePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      return nativePlay.call(this).catch((e: unknown) => {
        if ((e as { name?: string })?.name !== "AbortError") throw e;
      });
    };
    const restorePlay = () => setTimeout(() => { HTMLMediaElement.prototype.play = nativePlay; }, 3000);
    let stopped = false;
    let scanner: import("html5-qrcode").Html5Qrcode | null = null;
    let started = false;
    // stop only a scanner that is really running; it throws (not rejects) otherwise, e.g. when the modal closes mid-start
    const shutdown = (s: import("html5-qrcode").Html5Qrcode) => {
      const clear = () => { try { s.clear(); } catch { /* already cleared */ } };
      try {
        if (started) cameraReleased = s.stop().catch(() => {}).finally(clear);
        else clear();
      } catch {
        clear();
      }
    };
    let last = { code: "", at: 0 };
    let busy = false;

    (async () => {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats: F } = await import("html5-qrcode");
        await cameraReleased;
        if (stopped) return;
        scanner = new Html5Qrcode(regionId, {
          verbose: false,
          useBarCodeDetectorIfSupported: true,
          formatsToSupport: [F.QR_CODE, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.CODE_93, F.ITF],
        });
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: (w, h) => ({ width: Math.floor(Math.min(w * 0.9, 340)), height: Math.floor(Math.min(170, h * 0.8)) }) },
          async (text) => {
            const code = text.trim();
            const now = Date.now();
            if (!code || busy || (code === last.code && now - last.at < cooldownMs)) return;
            busy = true;
            last = { code, at: now };
            try {
              const r = await handler.current(code);
              feedback(r.ok);
              setStatus(r);
            } finally {
              last.at = Date.now();
              busy = false;
            }
          },
          () => {},
        );
        started = true;
        if (stopped) shutdown(scanner);
        else setStarting(false);
      } catch (e) {
        if (stopped) return;
        // html5-qrcode rejects with a plain string ("... NotAllowedError : Permission denied"), getUserMedia with a DOMException
        const err = e as { name?: string; message?: string };
        const name = err?.name ?? "";
        const raw = typeof e === "string" ? e : `${name}: ${err?.message ?? ""}`;
        let permission = "unknown";
        try {
          permission = (await navigator.permissions.query({ name: "camera" as PermissionName })).state;
        } catch { /* this browser cannot be asked about the camera */ }
        const policy = (document as Document & { featurePolicy?: { allowsFeature(f: string): boolean } }).featurePolicy;
        const info = `${raw} · permission: ${permission}${policy && !policy.allowsFeature("camera") ? " · blocked by Permissions-Policy" : ""}`;
        console.warn("camera start failed:", info);
        if (stopped) return;
        setDetail(info);
        setError(
          !window.isSecureContext
            ? "ক্যামেরা শুধু নিরাপদ (https) সংযোগে চালু হয় — সাইটটি https দিয়ে খুলুন"
            : /NotAllowed|Permission|Security/i.test(raw)
              ? "ক্যামেরার অনুমতি দেওয়া হয়নি — ব্রাউজারের সেটিংসে ক্যামেরা চালু করুন"
              : /NotFound|DevicesNotFound/i.test(raw)
                ? "কোনো ক্যামেরা পাওয়া যায়নি"
                : /NotReadable|TrackStart/i.test(raw)
                  ? "ক্যামেরা অন্য কোনো অ্যাপ বা ট্যাবে চালু আছে — সেটি বন্ধ করে আবার চেষ্টা করুন"
                  : "ক্যামেরা চালু করা যায়নি — আবার চেষ্টা করুন",
        );
        setStarting(false);
      }
    })();

    return () => {
      restorePlay();
      stopped = true;
      // still starting: the start() continuation above shuts it down once the camera is up
      if (scanner && started) shutdown(scanner);
    };
  }, [attempt]);

  const retry = () => {
    setError(null);
    setDetail(null);
    setStarting(true);
    setAttempt((n) => n + 1);
  };

  return (
    <div>
      {error ? (
        <div className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">
          <p>{t(error)}</p>
          {detail && <p className="mt-1 break-words font-mono text-[11px] font-normal text-red-600" translate="no">{detail}</p>}
          <button type="button" className="btn-secondary btn-sm mt-2" onClick={retry}>{t("আবার চেষ্টা করুন")}</button>
        </div>
      ) : (
        <>
          <div
            id={regionId}
            className="overflow-hidden rounded-lg bg-black [&_video]:w-full [&_video]:object-cover"
            style={height ? { height, minHeight: height } : undefined}
          />
          {starting && <p className="mt-2 text-center text-xs text-slate-500">{t("ক্যামেরা চালু হচ্ছে...")}</p>}
        </>
      )}
      {showStatus && status && (
        <p className={`mt-3 rounded-lg p-2.5 text-center text-sm font-bold ${status.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`} role="status">
          {status.ok ? "✓ " : "⚠ "}{status.message}
        </p>
      )}
    </div>
  );
}

export function BarcodeScannerModal({ onScan, onClose, cooldownMs = 3000 }: { onScan: (code: string) => Promise<ScanResult>; onClose: () => void; cooldownMs?: number }) {
  const t = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={t("ক্যামেরা দিয়ে স্ক্যান")}>
      <div className="w-full max-w-md rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">📷 {t("ক্যামেরা দিয়ে স্ক্যান")}</h2>
          <button type="button" className="btn-secondary btn-sm" onClick={onClose}>{t("বন্ধ করুন")}</button>
        </div>
        <BarcodeScannerView onScan={onScan} cooldownMs={cooldownMs} />
        <p className="mt-2 text-center text-xs text-slate-500">{t("বারকোড বা QR কোড ক্যামেরার সামনে ধরুন — একের পর এক স্ক্যান করা যাবে")}</p>
      </div>
    </div>
  );
}
