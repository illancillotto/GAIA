import type { ReactNode } from "react";

type WikiAuditCountListTone = "neutral" | "danger";

const toneClassNames: Record<WikiAuditCountListTone, { row: string; key: string; count: string }> = {
  neutral: { row: "bg-[#f7f8f5]", key: "text-[#1D4E35]", count: "text-gray-500" },
  danger: { row: "bg-[#fff6f6]", key: "text-rose-700", count: "text-rose-500" },
};

type WikiAuditCountListProps = {
  title: string;
  items: Array<{ key: string; count: ReactNode }>;
  emptyText: string;
  tone: WikiAuditCountListTone;
};

export function WikiAuditCountList({ title, items, emptyText, tone }: WikiAuditCountListProps) {
  const classNames = toneClassNames[tone];
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">{title}</p>
      <div className="mt-3 space-y-2">
        {items.length > 0 ? items.map((item) => (
          <div key={item.key} className={`flex items-center justify-between rounded-xl ${classNames.row} px-3 py-2 text-sm`}>
            <span className={`truncate font-medium ${classNames.key}`}>{item.key}</span>
            <span className={classNames.count}>{item.count}</span>
          </div>
        )) : <p className="text-sm text-gray-500">{emptyText}</p>}
      </div>
    </article>
  );
}
