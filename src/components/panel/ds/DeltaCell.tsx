import { DeltaPill } from "@/components/panel/brand/parts";

/**
 * Tablo hücresi: değer + altında önceki döneme göre değişim rozeti.
 */
export function DeltaCell({
  value,
  delta,
  invert,
  neutral,
}: {
  value: string;
  delta?: number | null;
  invert?: boolean;
  /** Yönsüz metrik (harcama): artış iyi/kötü sayılmaz. */
  neutral?: boolean;
}) {
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <span className="font-bold">{value}</span>
      <DeltaPill value={delta} invert={invert} neutral={neutral} />
    </span>
  );
}
