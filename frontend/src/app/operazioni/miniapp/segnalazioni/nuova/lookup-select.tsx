export type LookupItem = { id: string; code?: string; name?: string };

export function asLookupItems(value: unknown): LookupItem[] {
  return Array.isArray(value) ? (value as LookupItem[]) : [];
}

function LookupOptions({ items }: { items: LookupItem[] }) {
  return items.map((item) => (
    <option key={item.id} value={item.id}>
      {item.name ?? item.code ?? item.id}
    </option>
  ));
}

export function LookupSelect({
  label,
  placeholder,
  value,
  onChange,
  items,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  items: LookupItem[];
}) {
  return (
    <label className="block">
      <span className="label-caption">{label}</span>
      <select className="form-control mt-2" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{placeholder}</option>
        <LookupOptions items={items} />
      </select>
    </label>
  );
}
