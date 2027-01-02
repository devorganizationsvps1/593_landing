"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Clock, MousePointerClick, Route } from "lucide-react";
import { MetricsCard, PanelCard } from "@/components/panel/brand/BrandUi";
import ExpandableTable from "@/components/panel/brand/ExpandableTable";
import { EmptyState } from "@/components/panel/ds/EmptyState";
import { chipClass, toolChip } from "@/components/panel/ds/buttons";
import { LoadError } from "@/components/panel/geo/shared";
import { formatYmdTr } from "@/lib/date/tr";
import {
  AI_VISIT_DAYS,
  buildAiVisits,
  formatSeconds,
  type AiVisitRoute,
  type AiVisitRows,
  type PlatformFilter,
} from "@/lib/panel/ai-visits";
import { formatConv, formatNumber, formatRate } from "@/lib/panel/format";

type Loaded = { key: string; from: string; to: string; rows: AiVisitRows | null };

/** Yapay zekadan gelen trafik: kaynak → iniş sayfası → sonraki sayfalar ve işlemler. */
export default function GeoTraffic({ url }: { url: string }) {
  const [days, setDays] = useState<(typeof AI_VISIT_DAYS)[number]>(28);
  const [attempt, setAttempt] = useState(0);
  const [platform, setPlatform] = useState<PlatformFilter>("all");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const key = `${days}|${attempt}`;

  useEffect(() => {
    const abort = new AbortController();
    fetch(`${url}/traffic?days=${days}`, { signal: abort.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        setLoaded({ key, ...((await res.json()) as Omit<Loaded, "key">) });
      })
      .catch(() => {
        if (!abort.signal.aborted) setFailed(key);
      });
    return () => abort.abort();
  }, [url, days, key]);

  const data = loaded?.key === key ? loaded : null;
  const rows = data?.rows ?? null;
  const all = useMemo(() => (rows ? buildAiVisits(rows) : null), [rows]);
  // Yeni dönemde bu platformdan ziyaret yoksa tümü gösterilir.
  const active = all?.platforms.some((p) => p.id === platform) ? platform : "all";
  const r = useMemo(() => (rows ? buildAiVisits(rows, active) : null), [rows, active]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Dönem">
        {AI_VISIT_DAYS.map((d) => (
          <button key={d} type="button" aria-pressed={days === d} className={chipClass(days === d)} onClick={() => setDays(d)}>
            Son {d} gün
          </button>
        ))}
        {data ? (
          <span className="text-xs text-panel-fg-secondary">
            {formatYmdTr(data.from)} - {formatYmdTr(data.to)}. Bugünün verisi eksik olabilir.
          </span>
        ) : null}
      </div>

      {failed === key ? (
        <LoadError text="GA4 ziyaret verisi okunamadı." onRetry={() => setAttempt((n) => n + 1)} />
      ) : !data ? (
        <p role="status" className="text-sm text-panel-fg-secondary">Ziyaretler yükleniyor…</p>
      ) : !r || !all ? (
        <EmptyState
          title="GA4 bağlı değil"
          description="Ziyaretlerin nereden geldiği GA4'ten okunur. UTM & Entegrasyon sekmesinden GA4 mülkünü ekleyin."
        />
      ) : all.sessions === 0 ? (
        <EmptyState
          title="Bu dönemde yapay zekadan gelen ziyaret yok"
          description="GA4, ChatGPT, Gemini, Perplexity gibi kaynaklardan gelen bir oturum kaydetmemiş."
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Platform">
            <button type="button" aria-pressed={active === "all"} className={toolChip(active === "all")} onClick={() => setPlatform("all")}>
              Tümü ({formatNumber(all.sessions)})
            </button>
            {all.platforms.map((p) => (
              <button key={p.id} type="button" aria-pressed={active === p.id} className={toolChip(active === p.id)} onClick={() => setPlatform(p.id)}>
                {p.label} ({formatNumber(p.sessions)})
              </button>
            ))}
          </div>

          <MetricsCard
            main={[
              { label: "Ziyaret", metricKey: "aiSessions", value: formatNumber(r.sessions) },
              {
                label: "İlgilenen ziyaret",
                metricKey: "aiEngaged",
                value: r.sessions > 0 ? formatRate((r.engaged / r.sessions) * 100, 0) : null,
                hint: `${formatNumber(r.engaged)} ziyaret`,
              },
              { label: "Ortalama süre", value: formatSeconds(r.avgSeconds) },
              { label: "Dönüşüm", metricKey: "aiConversions", value: formatConv(r.conversions) },
            ]}
          />

          <PanelCard title="Nereden geldi, nereye gitti" icon={Route} note="İndiği sayfaya tıklayınca sonra baktığı sayfalar açılır." flush>
            <RouteList key={`${key}|${active}`} routes={r.routes} />
          </PanelCard>

          <PanelCard
            title="Neye tıkladı, ne yaptı"
            icon={MousePointerClick}
            note="Yalnızca GA4'e gönderilen işlemler görünür. Site içi bir butonun görünmesi için GTM'de olay olarak tanımlanması gerekir."
          >
            {r.actions.length === 0 ? (
              <p className="text-sm text-panel-fg-secondary">Kayıtlı tıklama veya işlem yok.</p>
            ) : (
              <ExpandableTable
                key={active}
                headers={["İşlem", "Platform", "Hangi sayfada", "Adet", "Dönüşüm"]}
                numericCols={[3, 4]}
                rows={r.actions.map((a) => (
                  <tr key={`${a.platform}|${a.label}|${a.page}|${a.link}`}>
                    <td className="min-w-44">
                      <span className="font-medium text-panel-fg">{a.label}</span>
                      {a.link ? (
                        <span className="block text-xs text-panel-fg-secondary [overflow-wrap:anywhere]">{a.link}</span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap">{a.platform}</td>
                    <td className="min-w-40 [overflow-wrap:anywhere]">{a.page}</td>
                    <td className="num">{formatNumber(a.count)}</td>
                    <td className="num">{formatConv(a.conversions)}</td>
                  </tr>
                ))}
              />
            )}
          </PanelCard>

          <PanelCard
            title="Son ziyaretler"
            icon={Clock}
            note="En yeni 200 giriş. Saat, GA4 mülkünün saat dilimindedir. GA4 kişi adı veya iletişim bilgisi vermez."
          >
            {r.visits.length === 0 ? (
              <p className="text-sm text-panel-fg-secondary">Tek tek ziyaret bilgisi yok.</p>
            ) : (
              <ExpandableTable
                key={active}
                headers={["Zaman", "Nereden", "İndiği sayfa", "Şehir", "Cihaz", "Ziyaretçi"]}
                rows={r.visits.map((v, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap tabular-nums">
                      {formatYmdTr(v.at.slice(0, 10))} {v.at.slice(11)}
                    </td>
                    <td className="whitespace-nowrap font-medium text-panel-fg">
                      {v.platform}
                      {v.sessions > 1 ? ` (${v.sessions})` : ""}
                    </td>
                    <td className="min-w-44 [overflow-wrap:anywhere]">{v.landing}</td>
                    <td>{v.city ?? "—"}</td>
                    <td>{v.device ?? "—"}</td>
                    <td className="whitespace-nowrap">{v.visitor ?? "—"}</td>
                  </tr>
                ))}
              />
            )}
          </PanelCard>

          <p className="text-xs text-panel-fg-secondary">
            Bazı yapay zeka uygulamaları kaynağı iletmez; o ziyaretler GA4&apos;te doğrudan trafik sayılır ve burada
            görünmez. Google AI Overviews tıklamaları da GA4&apos;te normal Google aramasından ayrılamaz; sayısı Mevcut
            durum bölümündedir.
          </p>
        </>
      )}
    </div>
  );
}

function RouteList({ routes }: { routes: AiVisitRoute[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="divide-y divide-panel-border">
        {(all ? routes : routes.slice(0, 10)).map((r, i) => {
          const on = open === r.landing;
          return (
            <li key={r.landing}>
              <button
                type="button"
                aria-expanded={on}
                aria-controls={`yol-${i}`}
                className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-panel-surface-muted"
                onClick={() => setOpen(on ? null : r.landing)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-panel-fg-secondary">
                    {r.platforms.map((p) => `${p.label} ${formatNumber(p.sessions)}`).join(", ")}
                  </span>
                  <span className="block text-sm font-medium text-panel-fg [overflow-wrap:anywhere]">{r.landing}</span>
                  <span className="block text-xs text-panel-fg-secondary">
                    Ortalama {formatSeconds(r.avgSeconds)}, {formatConv(r.conversions)} dönüşüm
                  </span>
                </span>
                <span className="shrink-0 text-right text-sm font-semibold tabular-nums text-panel-fg">
                  {formatNumber(r.sessions)}
                  <span className="block text-xs font-normal text-panel-fg-secondary">ziyaret</span>
                </span>
                <ChevronDown className={`size-4 shrink-0 text-zinc-500 transition ${on ? "rotate-180" : ""}`} aria-hidden />
              </button>
              {on ? (
                <div id={`yol-${i}`} className="border-t border-panel-border bg-panel-surface-muted/50 px-5 py-3 text-sm">
                  {r.next.length === 0 ? (
                    <p className="text-panel-fg-secondary">Başka sayfaya geçiş kaydedilmedi.</p>
                  ) : (
                    <>
                      <h4 className="text-xs font-semibold text-panel-fg-secondary">Sonra baktığı sayfalar</h4>
                      <ul className="mt-1 divide-y divide-panel-border">
                        {r.next.slice(0, 10).map((n) => (
                          <li key={n.page} className="flex justify-between gap-3 py-1.5">
                            <span className="min-w-0 text-panel-fg [overflow-wrap:anywhere]">{n.page}</span>
                            <span className="shrink-0 tabular-nums text-panel-fg-secondary">{formatNumber(n.views)} görüntüleme</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {routes.length > 10 ? (
        <div className="border-t border-panel-border px-5 py-3">
          <button type="button" aria-expanded={all} className={toolChip(false)} onClick={() => setAll((v) => !v)}>
            {all ? "Daha az göster" : `Kalan ${routes.length - 10} sayfayı göster`}
          </button>
        </div>
      ) : null}
    </>
  );
}
