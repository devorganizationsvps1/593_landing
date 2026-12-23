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

export type ParentGroup<R> = {
  key: string;
  /** Üst satırın adı: sette kampanya, reklamda set. */
  name: string;
  /** Yalnızca reklamda: setin kampanyası. */
  campaignId: string | null;
  campaignName: string | null;
  /** Üst satırdaki tüm alt satırların harcaması; filtreden etkilenmez. */
  spend: number;
  /** Üst satırdaki tüm alt satır sayısı; filtreden etkilenmez. */
  total: number;
  rows: R[];
};

/** Setleri kampanyasına, reklamları setine göre gruplar; harcaması çok olan önce. */
export function groupByParent<R extends ControlRow>(
  rows: readonly R[],
  level: "adset" | "ad",
  tree: MetaTree,
  campaigns: ReadonlyArray<{ id: string; name?: string | null }>,
): ParentGroup<R>[] {
  const campaignName = new Map(campaigns.map((c) => [c.id, c.name]));
  const setById = new Map<string, { name: string; campaignId: string }>();
  for (const [campaignId, sets] of tree.setsOf) for (const x of sets) setById.set(x.id, { name: x.name, campaignId });

  const links: ReadonlyMap<string, readonly ControlRow[]> = level === "adset" ? tree.setsOf : tree.adsOf;
  const parentOf = new Map<string, string>();
  for (const [parentId, children] of links) for (const c of children) parentOf.set(c.id, parentId);

  // Reklamda aynı kampanyanın setleri art arda gelsin: önce kampanya, sonra set harcaması.
  const campaignSpend = new Map(
    [...tree.setsOf].map(([id, sets]) => [id, sets.reduce((n, x) => n + x.totals.spend, 0)]),
  );
  const campaignOf = (key: string) => (level === "ad" ? (setById.get(key)?.campaignId ?? "") : "");

  const groups = new Map<string, ParentGroup<R>>();
  for (const r of rows) {
    const id = parentOf.get(r.id);
    const key = id ?? `name:${r.parent}`;
    let g = groups.get(key);
    if (!g) {
      const siblings = id ? (links.get(id) ?? []) : rows.filter((x) => !parentOf.has(x.id) && x.parent === r.parent);
      const set = level === "ad" && id ? setById.get(id) : undefined;
      g = {
        key,
        name: (level === "adset" ? id && campaignName.get(id) : set?.name) || r.parent || "—",
        campaignId: set?.campaignId ?? null,
        campaignName: set ? (campaignName.get(set.campaignId) ?? null) : null,
        spend: siblings.reduce((n, x) => n + x.totals.spend, 0),
        total: siblings.length,
        rows: [],
      };
      groups.set(key, g);
    }
    g.rows.push(r);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, rows: g.rows.sort(bySpend) }))
    .sort((a, b) => {
      const [x, y] = [campaignOf(a.key), campaignOf(b.key)];
      if (x !== y) return (campaignSpend.get(y) ?? 0) - (campaignSpend.get(x) ?? 0) || x.localeCompare(y);
      return b.spend - a.spend;
    });
}
