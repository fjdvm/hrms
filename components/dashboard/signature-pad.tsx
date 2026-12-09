"use client";

import { useEffect, useRef, useState } from "react";
import { Eraser, ImagePlus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SIGNATURE_MAX_BYTES, SIGNATURE_REFUSED, SIGNATURE_TYPES } from "@/lib/hr-report/signature-terms";

type Props = {
  name: string;
  /** The signature as an image URL (a data URL for a drawing or photo), or null when blank. Held in the browser only. */
  value: string | null;
  onChange: (value: string | null, file?: File) => void;
  /** Loads the Saved signature, when the Staff member has one. */
  onUseSaved?: () => void;
  hasSaved: boolean;
};

/** A square signing pad: draw with a pointer, or upload a photo of a signature (PNG, JPG or WEBP up to 2 MB). Clear starts again; Use saved fills the Saved signature. */
export function SignaturePad({ name, value, onChange, onUseSaved, hasSaved }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();

  // Draw the current value (a drawing, a photo or the Saved signature) so what is shown is what prints.
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    ctx.clearRect(0, 0, el.width, el.height);
    if (!value) return;
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(el.width / image.width, el.height / image.height, 1);
      ctx.drawImage(image, (el.width - image.width * scale) / 2, (el.height - image.height * scale) / 2, image.width * scale, image.height * scale);
    };
    image.src = value;
  }, [value]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * event.currentTarget.width, y: ((event.clientY - rect.top) / rect.height) * event.currentTarget.height };
  };
  const down = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = event.currentTarget.getContext("2d");
    if (!ctx) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true; setError(undefined);
    const { x, y } = point(event);
    ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.strokeStyle = "#18181b";
    ctx.beginPath(); ctx.moveTo(x, y);
  };
  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = event.currentTarget.getContext("2d");
    const { x, y } = point(event);
    ctx?.lineTo(x, y); ctx?.stroke();
  };
  const up = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    drawing.current = false;
    onChange(event.currentTarget.toDataURL("image/png"));
  };
  const clear = () => { setError(undefined); onChange(null); if (input.current) input.current.value = ""; };
  const upload = (file: File | undefined) => {
    if (!file) return;
    if (!(SIGNATURE_TYPES as readonly string[]).includes(file.type) || file.size > SIGNATURE_MAX_BYTES) { setError(SIGNATURE_REFUSED); return; }
    setError(undefined);
    const reader = new FileReader();
    reader.onload = () => onChange(String(reader.result), file);
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex flex-col gap-[8px]">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">Signature of {name}</span>
        <div className="flex gap-[6px]">
          {hasSaved && onUseSaved && <Button type="button" variant="ghost" onClick={onUseSaved} className="h-auto gap-[4px] px-[8px] py-[4px] text-[13px] shadow-none"><RotateCcw className="size-4" aria-hidden />Use saved</Button>}
          <Button type="button" variant="ghost" onClick={clear} className="h-auto gap-[4px] px-[8px] py-[4px] text-[13px] shadow-none"><Eraser className="size-4" aria-hidden />Clear</Button>
        </div>
      </div>
      <canvas ref={canvas} width={720} height={200} aria-label="Signature pad: draw your signature" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}
        className="h-[140px] w-full touch-none border border-dashed border-zinc-300 bg-white" />
      <div className="flex items-center justify-between gap-[8px]">
        <button type="button" onClick={() => input.current?.click()} className="flex items-center gap-[6px] text-[13px] font-medium text-[#5b2a86] hover:underline"><ImagePlus className="size-4" aria-hidden />Upload signature photo</button>
        <span className="text-xs text-zinc-500">PNG, JPG, or WEBP up to 2 MB</span>
        <input ref={input} type="file" accept={SIGNATURE_TYPES.join(",")} className="sr-only" aria-label="Upload signature photo" onChange={(event) => upload(event.target.files?.[0])} />
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
