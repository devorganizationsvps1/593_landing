import { addDaysYmd } from "@/lib/date/tr";

/** İlk seed: geçmiş insight’lar tek dönemde kalır; sonraki değişiklikten itibaren split. */
export const CREATIVE_PERIOD_EPOCH = "2000-01-01";

export type CreativeIdentity = {
  creativeId: string;
  imageHash: string;
  effectiveObjectStoryId: string;
};

export function normalizeCreativeIdentity(opts: {
  creativeId?: string | null;
  imageHash?: string | null;
  effectiveObjectStoryId?: string | null;
}): CreativeIdentity {
  return {
    creativeId: (opts.creativeId || "").trim(),
    imageHash: (opts.imageHash || "").trim(),
    effectiveObjectStoryId: (opts.effectiveObjectStoryId || "").trim(),
  };
}

/** Debug / test için birleşik imza. */
export function creativeSignature(id: CreativeIdentity): string {
  return `${id.creativeId}|${id.imageHash}|${id.effectiveObjectStoryId}`;
}

export function hasCreativeIdentity(id: CreativeIdentity): boolean {
  return Boolean(id.creativeId || id.imageHash || id.effectiveObjectStoryId);
}

/**
 * Bilinen alanlar çelişiyorsa değişim. Bir taraf boşsa (sinyal yeni doldu) değişim sayılmaz.
 */
export function creativeIdentityChanged(
  previous: CreativeIdentity,
  next: CreativeIdentity,
): boolean {
  const prev = normalizeCreativeIdentity(previous);
  const cur = normalizeCreativeIdentity(next);
  if (prev.creativeId && cur.creativeId && prev.creativeId !== cur.creativeId) {
    return true;
  }
  if (prev.imageHash && cur.imageHash && prev.imageHash !== cur.imageHash) {
    return true;
  }
  if (
    prev.effectiveObjectStoryId &&
    cur.effectiveObjectStoryId &&
    prev.effectiveObjectStoryId !== cur.effectiveObjectStoryId
  ) {
    return true;
  }
  return false;
}

/**
 * Sync sırasında dönem aç/kapa kararı.
 * - İlk kayıt: epoch’tan bugüne açık dönem.
 * - Bilinen sinyal değişti: önceki dönemi dünle kapat, bugünden yeni aç.
 * - Aynı / zenginleşen sinyal: no-op (alan doldurma sync’te yapılır).
 */
export function planCreativePeriodUpdate(opts: {
  todayYmd: string;
  previous: CreativeIdentity | null;
  next: CreativeIdentity;
  /** Açık (validTo = null) dönem var mı? */
  hasOpenPeriod: boolean;
}): {
  closeValidTo: string | null;
  openFrom: string | null;
  openIdentity: CreativeIdentity | null;
} {
  const next = normalizeCreativeIdentity(opts.next);
  if (!hasCreativeIdentity(next)) {
    return { closeValidTo: null, openFrom: null, openIdentity: null };
  }

  if (!opts.hasOpenPeriod) {
    return {
      closeValidTo: null,
      openFrom: CREATIVE_PERIOD_EPOCH,
      openIdentity: next,
    };
  }

  const prev = opts.previous
    ? normalizeCreativeIdentity(opts.previous)
    : { creativeId: "", imageHash: "", effectiveObjectStoryId: "" };

  if (!hasCreativeIdentity(prev) || !creativeIdentityChanged(prev, next)) {
    return { closeValidTo: null, openFrom: null, openIdentity: null };
  }

  const yesterday = addDaysYmd(opts.todayYmd, -1);
  return {
    closeValidTo: yesterday,
    openFrom: opts.todayYmd,
    openIdentity: next,
  };
}

/** Reklam seti yapı kimliği (optimizasyon / yönlendirme / bütçe). */
export type AdSetStructureIdentity = {
  optimizationGoal: string;
  destinationType: string;
  dailyBudgetMinor: string;
  lifetimeBudgetMinor: string;
};

export function normalizeAdSetStructureIdentity(opts: {
  optimizationGoal?: string | null;
  destinationType?: string | null;
  dailyBudgetMinor?: string | null;
  lifetimeBudgetMinor?: string | null;
}): AdSetStructureIdentity {
  return {
    optimizationGoal: (opts.optimizationGoal || "").trim().toUpperCase(),
    destinationType: (opts.destinationType || "").trim().toUpperCase(),
    dailyBudgetMinor: (opts.dailyBudgetMinor || "").trim(),
    lifetimeBudgetMinor: (opts.lifetimeBudgetMinor || "").trim(),
  };
}

export function hasAdSetStructureIdentity(id: AdSetStructureIdentity): boolean {
  return Boolean(
    id.optimizationGoal ||
      id.destinationType ||
      id.dailyBudgetMinor ||
      id.lifetimeBudgetMinor,
  );
}

export function adSetStructureChanged(
  previous: AdSetStructureIdentity,
  next: AdSetStructureIdentity,
): boolean {
  const prev = normalizeAdSetStructureIdentity(previous);
  const cur = normalizeAdSetStructureIdentity(next);
  const conflict = (a: string, b: string) => Boolean(a && b && a !== b);
  return (
    conflict(prev.optimizationGoal, cur.optimizationGoal) ||
    conflict(prev.destinationType, cur.destinationType) ||
    conflict(prev.dailyBudgetMinor, cur.dailyBudgetMinor) ||
    conflict(prev.lifetimeBudgetMinor, cur.lifetimeBudgetMinor)
  );
}

export function planAdSetPeriodUpdate(opts: {
  todayYmd: string;
  previous: AdSetStructureIdentity | null;
  next: AdSetStructureIdentity;
  hasOpenPeriod: boolean;
}): {
  closeValidTo: string | null;
  openFrom: string | null;
  openIdentity: AdSetStructureIdentity | null;
} {
  const next = normalizeAdSetStructureIdentity(opts.next);
  if (!hasAdSetStructureIdentity(next)) {
    return { closeValidTo: null, openFrom: null, openIdentity: null };
  }
  if (!opts.hasOpenPeriod) {
    return {
      closeValidTo: null,
      openFrom: CREATIVE_PERIOD_EPOCH,
      openIdentity: next,
    };
  }
  const prev = opts.previous
    ? normalizeAdSetStructureIdentity(opts.previous)
    : normalizeAdSetStructureIdentity({});
  if (!hasAdSetStructureIdentity(prev) || !adSetStructureChanged(prev, next)) {
    return { closeValidTo: null, openFrom: null, openIdentity: null };
  }
  return {
    closeValidTo: addDaysYmd(opts.todayYmd, -1),
    openFrom: opts.todayYmd,
    openIdentity: next,
  };
}

/** Anlamlı cutover: epoch seed değil, gerçek bir değişiklikten sonraki ilk gün. */
export function isMeaningfulChangeSince(since: string | null | undefined): boolean {
  return Boolean(since && since > CREATIVE_PERIOD_EPOCH);
}

function shortId(id: string): string {
  const t = id.trim();
  if (t.length <= 10) return t || "—";
  return `${t.slice(0, 4)}…${t.slice(-4)}`;
}

/** Sync / UI: kreatif dönem farkının Türkçe özeti. */
export function summarizeCreativeChange(
  previous: CreativeIdentity,
  next: CreativeIdentity,
): string {
  const prev = normalizeCreativeIdentity(previous);
  const cur = normalizeCreativeIdentity(next);
  const parts: string[] = [];
  if (prev.creativeId && cur.creativeId && prev.creativeId !== cur.creativeId) {
    parts.push(`kreatif ${shortId(prev.creativeId)} → ${shortId(cur.creativeId)}`);
  }
  if (prev.imageHash && cur.imageHash && prev.imageHash !== cur.imageHash) {
    parts.push("görsel / medya değişti");
  }
  if (
    prev.effectiveObjectStoryId &&
    cur.effectiveObjectStoryId &&
    prev.effectiveObjectStoryId !== cur.effectiveObjectStoryId
  ) {
    parts.push("gönderi / story değişti");
  }
  return parts.join(" · ") || "kreatif güncellendi";
}

/** Sync / UI: set yapı farkının Türkçe özeti. */
export function summarizeAdSetChange(
  previous: AdSetStructureIdentity,
  next: AdSetStructureIdentity,
): string {
  const prev = normalizeAdSetStructureIdentity(previous);
  const cur = normalizeAdSetStructureIdentity(next);
  const parts: string[] = [];
  if (
    prev.optimizationGoal &&
    cur.optimizationGoal &&
    prev.optimizationGoal !== cur.optimizationGoal
  ) {
    parts.push(`optimizasyon ${prev.optimizationGoal} → ${cur.optimizationGoal}`);
  }
  if (
    prev.destinationType &&
    cur.destinationType &&
    prev.destinationType !== cur.destinationType
  ) {
    parts.push(`yönlendirme ${prev.destinationType} → ${cur.destinationType}`);
  }
  if (
    prev.dailyBudgetMinor &&
    cur.dailyBudgetMinor &&
    prev.dailyBudgetMinor !== cur.dailyBudgetMinor
  ) {
    parts.push("günlük bütçe değişti");
  }
  if (
    prev.lifetimeBudgetMinor &&
    cur.lifetimeBudgetMinor &&
    prev.lifetimeBudgetMinor !== cur.lifetimeBudgetMinor
  ) {
    parts.push("ömür boyu bütçe değişti");
  }
  return parts.join(" · ") || "reklam seti yapısı güncellendi";
}
