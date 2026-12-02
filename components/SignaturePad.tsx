"use client";

import React, { useRef, useState } from "react";
import { Check, Eraser, Loader2, PenTool } from "lucide-react";

interface SignaturePadProps {
  label: string;
  sublabel?: string;
  onSavePng: (file: File) => Promise<void>;
  disabled?: boolean;
}

export default function SignaturePad({
  label,
  sublabel,
  onSavePng,
  disabled = false,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasInk, setHasInk] = useState(false);
  const [saving, setSaving] = useState(false);

  function getCoords(
    e: React.PointerEvent<HTMLCanvasElement>,
    canvas: HTMLCanvasElement
  ) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function startDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getCoords(e, canvas);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDrawing(true);
    setHasInk(true);
  }

  function moveDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing || disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = getCoords(e, canvas);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function endDraw() {
    setDrawing(false);
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
  }

  async function applySignature() {
    const canvas = canvasRef.current;
    if (!canvas || !hasInk || saving) return;
    setSaving(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png")
      );
      if (!blob) return;
      const file = new File([blob], "signature-drawn.png", {
        type: "image/png",
      });
      await onSavePng(file);
      clearCanvas();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 uppercase">
          <PenTool className="h-3.5 w-3.5 text-blue-600" />
          <span>{label}</span>
          {sublabel && (
            <span className="font-normal normal-case text-slate-400">
              {sublabel}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {hasInk && !disabled && (
            <>
              <button
                type="button"
                onClick={clearCanvas}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-slate-600 hover:bg-slate-100"
              >
                <Eraser className="h-3 w-3" />
                Clear
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={applySignature}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Check className="h-3 w-3" />
                )}
                Use Sign
              </button>
            </>
          )}
        </div>
      </div>

      <div className="relative rounded-lg border border-dashed border-slate-300 bg-slate-50/50 overflow-hidden">
        <canvas
          ref={canvasRef}
          width={420}
          height={110}
          onPointerDown={startDraw}
          onPointerMove={moveDraw}
          onPointerUp={endDraw}
          onPointerCancel={endDraw}
          className="w-full h-24 touch-none cursor-crosshair block"
        />
        {!hasInk && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400">
            <span className="text-[11px]">Sign here with touch or mouse</span>
            <span className="w-40 border-b border-dotted border-slate-300 mt-3" />
          </div>
        )}
      </div>
    </div>
  );
}
