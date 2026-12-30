interface ColorPickerFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  compact?: boolean;
  swatches?: Array<{ label: string; hex: string }>;
}

export function ColorPickerField({
  label,
  value,
  onChange,
  compact,
  swatches,
}: ColorPickerFieldProps) {
  const safeHex = /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#7C83FD";

  return (
    <div className={`flex flex-col gap-1.5 ${compact ? "" : "w-full"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-zinc-400">{label}</span>
        {swatches && swatches.length > 0 && (
          <div className="flex items-center gap-1">
            {swatches.map((s) => (
              <button
                key={s.label}
                type="button"
                title={`Use ${s.label} (${s.hex})`}
                onClick={() => onChange(s.hex.toUpperCase())}
                className="h-3.5 w-3.5 rounded-full border border-white/25 shadow-sm transition hover:scale-125"
                style={{ backgroundColor: s.hex }}
              />
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 shadow-inner transition focus-within:border-white/25">
        <input
          type="color"
          value={safeHex}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-6 w-6 shrink-0"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => {
            const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
            onChange(v.toUpperCase());
          }}
          maxLength={7}
          className="w-20 bg-transparent font-mono text-xs font-medium tracking-wide text-zinc-200 outline-none"
        />
      </div>
    </div>
  );
}
