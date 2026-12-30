import type { ReactNode } from "react";

export interface SubTabItem<T extends string> {
  key: T;
  label: string;
  badge?: string | number;
  icon?: ReactNode;
}

interface SubTabsProps<T extends string> {
  items: ReadonlyArray<SubTabItem<T>>;
  active: T;
  onChange: (key: T) => void;
  rightSlot?: ReactNode;
}

export function SubTabs<T extends string>({
  items,
  active,
  onChange,
  rightSlot,
}: SubTabsProps<T>) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.07] bg-[#0e0f14] p-1.5">
      <div className="flex flex-wrap items-center gap-1">
        {items.map((item) => {
          const isActive = item.key === active;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onChange(item.key)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                isActive
                  ? "bg-white/[0.1] text-white shadow-sm ring-1 ring-white/10"
                  : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                    isActive
                      ? "bg-white/15 text-white"
                      : "bg-white/[0.05] text-zinc-500"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {rightSlot && <div className="flex items-center gap-2 px-1">{rightSlot}</div>}
    </div>
  );
}
