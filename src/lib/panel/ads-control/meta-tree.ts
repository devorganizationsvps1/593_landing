import type { ControlCreative, ControlRow } from "./load";

export type MetaTree = {
  /** Kampanya kimliği → setler (harcamaya göre). */
  setsOf: Map<string, ControlRow[]>;
  /** Set kimliği → reklamlar (harcamaya göre). */
  adsOf: Map<string, ControlCreative[]>;
};

const bySpend = (a: ControlRow, b: ControlRow) => b.totals.spend - a.totals.spend;

function groupChildren<C extends ControlRow>(
  parents: readonly ControlRow[],
  children: readonly C[],
  parentId: (c: C) => string | undefined,
): Map<string, C[]> {
  const out = new Map<string, Map<string, C>>(parents.map((p) => [p.id, new Map()]));
  const idByName = new Map(parents.map((p) => [p.name, p.id]));
  for (const c of children) {
    // Ada göre eşleme yalnızca kimliği olmayan eski satırlar için: aynı adlı
    // setler birbirinin reklamını göstermesin.
    const id = parentId(c) || idByName.get(c.parent);
    if (id) out.get(id)?.set(c.id, c);
  }
  return new Map([...out].map(([id, list]) => [id, [...list.values()].sort(bySpend)]));
}

export function buildMetaTree(
  campaigns: readonly ControlRow[],
  adsets: readonly ControlRow[],
  ads: readonly ControlCreative[],
): MetaTree {
  return {
    setsOf: groupChildren(campaigns, adsets, (s) => s.campaignId),
    adsOf: groupChildren(adsets, ads, (a) => a.adsetId),
  };
}
