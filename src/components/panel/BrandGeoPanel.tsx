"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { btnPrimary, btnSecondary, chipClass, fieldClass } from "@/components/panel/ds/buttons";
import GeoOverview from "@/components/panel/geo/GeoOverview";
import GeoPotential from "@/components/panel/geo/GeoPotential";
import GeoQueries from "@/components/panel/geo/GeoQueries";
import GeoTraffic from "@/components/panel/geo/GeoTraffic";
import { themeStyle } from "@/components/panel/brand/parts";
import { confirmDialog } from "@/components/panel/ds/confirm";
import { formatYmdTr } from "@/lib/date/tr";
import { monthsBack } from "@/lib/panel/ai-search";
import { geoTasks, queryKey, questionStatuses, type GeoDiscoveryView } from "@/lib/panel/geo-queries";
import {
  GEO_MAX_RUNS,
  GEO_PLATFORMS,
  buildGeoVisibility,
  checkInputError,
  monthLabel,
  parseCompetitors,
  type GeoPlatformId,
  type GeoState,
} from "@/lib/panel/geo-visibility";

type Draft = { runs: string; mentions: string; citations: string; competitors: string };
const EMPTY: Draft = { runs: "", mentions: "", citations: "", competitors: "" };

const CARD = "space-y-4 rounded-panel-md border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5";
const NUM = "h-10 w-20 rounded-xl border border-zinc-300 bg-white px-3 text-sm tabular-nums text-[#141111] focus:border-[#141111] focus:outline-none";

const int = (s: string) => (s.trim() === "" ? 0 : Number(s));

const VIEWS = [
  { id: "durum", label: "Mevcut durum" },
  { id: "trafik", label: "Yapay zeka trafiği" },
  { id: "sorgular", label: "Takip edilen sorgular" },
  { id: "potansiyel", label: "Potansiyel sorgular" },
  { id: "olcum", label: "Ölçüm girişi" },
  { id: "isler", label: "Yapılan işler" },
] as const;
type View = (typeof VIEWS)[number]["id"];

/** Ajans: GEO durumu, sorgu takibi, potansiyel sorgular ve aylık ölçüm. */
export default function BrandGeoPanel({
  tenantSlug,
  brandName,
  initialState,
  today,
  canEdit,
}: {
  tenantSlug: string;
  brandName: string;
  initialState: GeoState;
  /** İstanbul günü (YYYY-MM-DD). */
  today: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState(initialState);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [platform, setPlatform] = useState<GeoPlatformId>("chatgpt");
  /** Yalnız elle değiştirilen satırlar. */
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [questions, setQuestions] = useState("");
  const [action, setAction] = useState({ date: today, title: "" });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [view, setView] = useState<View>("durum");
  const [discovery, setDiscovery] = useState<GeoDiscoveryView | "loading" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  const url = `/api/panel/tenants/${encodeURIComponent(tenantSlug)}/geo`;
  // Google verisi yavaş gelebilir; sayfayı bekletmemek için sekme açılınca istenir.
  useEffect(() => {
    const abort = new AbortController();
    fetch(`${url}/discovery`, { signal: abort.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        setDiscovery((await res.json()) as GeoDiscoveryView);
      })
      .catch(() => {
        if (!abort.signal.aborted) setDiscovery("error");
      });
    return () => abort.abort();
  }, [url, attempt]);

  function retry() {
    setDiscovery("loading");
    setAttempt((n) => n + 1);
  }

  const search = typeof discovery === "object" ? discovery.search.data : null;
  const visibility = useMemo(() => buildGeoVisibility(state, brandName), [state, brandName]);
  const statuses = useMemo(
    () => questionStatuses(state, brandName, search ? [...search.matched, ...search.candidates] : []),
    [state, brandName, search],
  );
  const potential = useMemo(() => {
    const tracked = new Set(state.questions.filter((q) => q.active).map((q) => queryKey(q.text)));
    return (search?.candidates ?? []).filter((c) => !tracked.has(queryKey(c.query)));
  }, [state.questions, search]);

  const dirty = Object.keys(drafts).length > 0;
  const checks = state.checks.filter((c) => c.month === month && c.platform === platform);
  // Takipten çıkan soru, yalnız sonucu olan ayda görünür.
  const rows = state.questions.filter((q) => q.active || checks.some((c) => c.questionId === q.id));
  const active = state.questions.filter((q) => q.active);

  function valueOf(id: string): Draft {
    const c = checks.find((x) => x.questionId === id);
    return (
      drafts[id] ??
      (c
        ? {
            runs: String(c.runs),
            mentions: String(c.mentions),
            citations: String(c.citations),
            competitors: c.competitors.join(", "),
          }
        : EMPTY)
    );
  }

  async function send(method: "POST" | "PUT" | "DELETE", query: string, body: unknown, done: string): Promise<boolean> {
    setPending(true);
    setMessage(null);
    try {
      const res = await fetch(url + query, {
        method,
        ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
      });
      const j = (await res.json().catch(() => null)) as { state?: GeoState; error?: string } | null;
      if (!res.ok || !j?.state) {
        setMessage({ ok: false, text: j?.error || "İşlem tamamlanamadı" });
        return false;
      }
      setState(j.state);
      setMessage({ ok: true, text: done });
      router.refresh();
      return true;
    } catch {
      setMessage({ ok: false, text: "Bağlantı kurulamadı, tekrar deneyin" });
      return false;
    } finally {
      setPending(false);
    }
  }

  async function change(next: () => void) {
    if (dirty && !(await confirmDialog("Kaydedilmemiş sonuçlar silinecek. Devam edilsin mi?"))) return;
    setDrafts({});
    setMessage(null);
    next();
  }

  async function removeQuestion(id: string) {
    if (!(await confirmDialog("Soru takipten çıkarılsın mı? Girilmiş geçmiş sonuçlar korunur."))) return;
    if (await send("DELETE", `?question=${encodeURIComponent(id)}`, null, "Soru takipten çıkarıldı")) {
      setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([key]) => key !== id)));
    }
  }

  async function saveChecks() {
    const payload = Object.entries(drafts).map(([questionId, d]) =>
      d.runs.trim() === ""
        ? { questionId, runs: null }
        : { questionId, runs: int(d.runs), mentions: int(d.mentions), citations: int(d.citations), competitors: d.competitors },
    );
    for (const r of payload) {
      const d = drafts[r.questionId]!;
      const error =
        r.runs == null
          ? d.mentions.trim() || d.citations.trim() || d.competitors.trim()
            ? "Kaç kez sorulduğunu yazın"
            : null
          : checkInputError({
              questionId: r.questionId,
              runs: r.runs,
              mentions: r.mentions ?? 0,
              citations: r.citations ?? 0,
              competitors: parseCompetitors(r.competitors ?? ""),
            });
      if (error) {
        const text = state.questions.find((q) => q.id === r.questionId)?.text ?? "";
        setMessage({ ok: false, text: `"${text}": ${error}` });
        return;
      }
    }
    const body = { month, platform, rows: payload };
    if (await send("PUT", "", body, "Sonuçlar kaydedildi")) setDrafts({});
  }

  return (
    <div className="space-y-5" style={themeStyle("seo")}>
      <nav aria-label="GEO bölümleri" className="flex flex-wrap gap-2">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={view === v.id}
            className={chipClass(view === v.id)}
            onClick={() => {
              setView(v.id);
              setMessage(null);
            }}
          >
            {v.label}
            {v.id === "sorgular" && active.length > 0 ? ` (${active.length})` : ""}
            {v.id === "potansiyel" && potential.length > 0 ? ` (${potential.length})` : ""}
          </button>
        ))}
      </nav>

      <p aria-live="polite" className={message ? `text-sm font-medium ${message.ok ? "text-emerald-700" : "text-red-700"}` : "sr-only"}>
        {message?.text}
      </p>

      {view === "durum" ? (
        <GeoOverview
          visibility={visibility}
          statuses={statuses}
          tasks={geoTasks(statuses)}
          discovery={discovery}
          onRetry={retry}
          onOpenQueries={() => setView("sorgular")}
        />
      ) : null}
      {view === "trafik" ? <GeoTraffic url={url} /> : null}
      {view === "potansiyel" ? (
        <GeoPotential
          rows={potential}
          discovery={discovery}
          canEdit={canEdit}
          pending={pending}
          onRetry={retry}
          onTrack={(query) => void send("POST", "", { questions: query }, `"${query}" takibe alındı`)}
        />
      ) : null}
      {view === "sorgular" ? (
        <GeoQueries
          rows={statuses}
          canEdit={canEdit}
          pending={pending}
          onRemove={(id) => void removeQuestion(id)}
          onMeasure={() => setView("olcum")}
          onDiscover={() => setView("potansiyel")}
        />
      ) : null}

      {view === "olcum" ? (
      <section className={CARD}>
        <div>
          <h3 className="text-sm font-semibold text-panel-fg">Aylık ölçüm</h3>
          <p className="mt-1 text-xs text-panel-fg-secondary">
            Her soruyu platformda yeni ve oturumsuz bir sohbette, mümkünse 3 kez sorun. Kaydedilen sonuçlar markanın
            SEO - GEO sayfasında hemen görünür.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Ay"
            className={fieldClass}
            value={month}
            disabled={pending}
            onChange={(e) => {
              const v = e.target.value;
              void change(() => setMonth(v));
            }}
          >
            {monthsBack(today.slice(0, 7), 12).reverse().map((m) => (
              <option key={m} value={m}>{monthLabel(m, true)}</option>
            ))}
          </select>
          {GEO_PLATFORMS.map((p) => {
            const n = state.checks.filter((c) => c.month === month && c.platform === p.id).length;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={platform === p.id}
                disabled={pending}
                className={chipClass(platform === p.id)}
                onClick={() => platform !== p.id && void change(() => setPlatform(p.id))}
              >
                {p.label}
                {n > 0 ? ` (${n})` : ""}
              </button>
            );
          })}
        </div>

        {rows.length === 0 ? (
          <p className="text-sm text-panel-fg-secondary">Önce takip edilecek soruları ekleyin.</p>
        ) : (
          <>
            <ul className="divide-y divide-panel-border">
              {rows.map((q) => {
                const v = valueOf(q.id);
                const set = (k: keyof Draft, value: string) => setDrafts((d) => ({ ...d, [q.id]: { ...v, [k]: value } }));
                return (
                  <li key={q.id} className="space-y-2 py-3">
                    <p className="text-sm font-medium text-panel-fg">{q.text}</p>
                    <div className="flex flex-wrap items-end gap-3">
                      {(
                        [
                          ["runs", "Soruldu"],
                          ["mentions", "Marka geçti"],
                          ["citations", "Link verdi"],
                        ] as const
                      ).map(([k, label]) => (
                        <label key={k} className="grid gap-1 text-xs text-panel-fg-secondary">
                          {label}
                          <input
                            type="number"
                            inputMode="numeric"
                            min={k === "runs" ? 1 : 0}
                            max={GEO_MAX_RUNS}
                            step={1}
                            className={NUM}
                            value={v[k]}
                            disabled={!canEdit || pending}
                            onChange={(e) => set(k, e.target.value)}
                          />
                        </label>
                      ))}
                      <label className="grid min-w-52 flex-1 gap-1 text-xs text-panel-fg-secondary">
                        Cevapta geçen rakipler (virgülle ayırın)
                        <input
                          type="text"
                          className={`${NUM} w-full`}
                          value={v.competitors}
                          disabled={!canEdit || pending}
                          onChange={(e) => set("competitors", e.target.value)}
                        />
                      </label>
                    </div>
                  </li>
                );
              })}
            </ul>
            {canEdit ? (
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className={btnPrimary} disabled={!dirty || pending} onClick={() => void saveChecks()}>
                  {pending ? "Kaydediliyor…" : "Sonuçları kaydet"}
                </button>
                <span className="text-xs text-panel-fg-secondary">
                  Bir sonucu silmek için satırdaki tüm alanları boşaltıp kaydedin.
                </span>
              </div>
            ) : null}
          </>
        )}
      </section>
      ) : null}

      {view === "sorgular" && canEdit ? (
        <section className={CARD}>
          <div>
            <h3 className="text-sm font-semibold text-panel-fg">Yeni sorgu ekle</h3>
            <p className="mt-1 text-xs text-panel-fg-secondary">
              Müşterinin yapay zekaya soracağı gibi yazın, marka adını kullanmayın. Aylar karşılaştırılabilsin diye seti
              sık değiştirmeyin.
            </p>
          </div>
          {canEdit ? (
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await send("POST", "", { questions }, "Sorular eklendi")) setQuestions("");
              }}
            >
              <label className="grid gap-1 text-xs text-panel-fg-secondary">
                Yeni sorular (her satıra bir soru)
                <textarea
                  rows={4}
                  className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-[#141111] focus:border-[#141111] focus:outline-none"
                  value={questions}
                  onChange={(e) => setQuestions(e.target.value)}
                />
              </label>
              <button type="submit" className={btnSecondary} disabled={pending || !questions.trim()}>
                Soruları ekle
              </button>
            </form>
          ) : null}
        </section>
      ) : null}

      {view === "isler" ? (
        <section className={CARD}>
          <div>
            <h3 className="text-sm font-semibold text-panel-fg">Yapılan GEO çalışmaları</h3>
            <p className="mt-1 text-xs text-panel-fg-secondary">
              Görünürlük grafiğinde işaretlenir; marka da görür. Örnek: &quot;Ürün sayfalarına SSS eklendi&quot;.
            </p>
          </div>
          {state.actions.length > 0 ? (
            <ul className="divide-y divide-panel-border text-sm">
              {state.actions.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {a.title}
                    <span className="block text-xs text-panel-fg-secondary">{formatYmdTr(a.date)}</span>
                  </span>
                  {canEdit ? (
                    <button
                      type="button"
                      aria-label={`Sil: ${a.title}`}
                      className="grid size-10 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100 hover:text-red-700"
                      disabled={pending}
                      onClick={async () => {
                        if (await confirmDialog("Çalışma silinsin mi?")) {
                          await send("DELETE", `?action=${encodeURIComponent(a.id)}`, null, "Çalışma silindi");
                        }
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {canEdit ? (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await send("POST", "", action, "Çalışma eklendi")) setAction({ date: today, title: "" });
              }}
            >
              <label className="grid gap-1 text-xs text-panel-fg-secondary">
                Tarih
                <input
                  type="date"
                  required
                  max={today}
                  className={fieldClass}
                  value={action.date}
                  onChange={(e) => setAction((a) => ({ ...a, date: e.target.value }))}
                />
              </label>
              <label className="grid min-w-52 flex-1 gap-1 text-xs text-panel-fg-secondary">
                Yapılan iş
                <input
                  type="text"
                  required
                  maxLength={120}
                  className={fieldClass}
                  value={action.title}
                  onChange={(e) => setAction((a) => ({ ...a, title: e.target.value }))}
                />
              </label>
              <button type="submit" className={btnSecondary} disabled={pending || !action.title.trim()}>
                Ekle
              </button>
            </form>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
