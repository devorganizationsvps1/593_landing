import { NextResponse } from "next/server";
import { getIstanbulTodayYmd } from "@/lib/date/now";
import { prisma } from "@/lib/db";
import { useMockPanelData as isMockPanelData } from "@/lib/integrations/tokens";
import { loadGeoDiscovery } from "@/lib/panel/geo-discovery";
import { brandTerms, potentialQueries, queryKey, type GeoDiscoveryView } from "@/lib/panel/geo-queries";
import { requireStaffApi } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";

/** GET — GEO sekmesi: Google sorguları, yapay zeka sonuçları ve GA4 trafiği (yalnız ekip). */
export async function GET(_request: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { session, error } = await requireStaffApi();
  if (error || !session) return error ?? NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { slug } = await ctx.params;
  const tenant = await prisma.tenant.findUnique({
    where: { slug: decodeURIComponent(slug).trim().toLowerCase() },
    select: {
      slug: true,
      name: true,
      website: true,
      geoQuestions: { where: { active: true }, select: { text: true } },
      disabledIntegrations: true,
      mapping: { select: { gscSiteUrl: true, ga4PropertyId: true } },
    },
  });
  if (!tenant) return NextResponse.json({ error: "Marka bulunamadı" }, { status: 404 });
  const off = (id: string) => tenant.disabledIntegrations.includes(id);
  const discovery = await loadGeoDiscovery({
    slug: tenant.slug,
    siteUrl: off("gsc") ? null : tenant.mapping?.gscSiteUrl,
    propertyId: off("ga4") ? null : tenant.mapping?.ga4PropertyId,
    today: await getIstanbulTodayYmd(),
    mock: isMockPanelData(),
  });
  const { search } = discovery;
  const tracked = new Set(tenant.geoQuestions.map((q) => queryKey(q.text)));
  // Ham liste binlerce satır olabilir; ekrana yalnız adaylar ve takipteki sorgular gider.
  const view: GeoDiscoveryView = {
    ...discovery,
    search:
      search.status === "ok"
        ? {
            status: "ok",
            data: {
              from: search.data.from,
              to: search.data.to,
              candidates: potentialQueries({
                queries: search.data.queries,
                pages: search.data.pages,
                brands: brandTerms(tenant.name, tenant.website || tenant.mapping?.gscSiteUrl),
              }),
              matched: search.data.queries
                .filter((r) => tracked.has(queryKey(r.keys[0] ?? "")))
                .map((r) => ({ query: r.keys[0] ?? "", impressions: r.impressions })),
            },
          }
        : search,
  };
  return NextResponse.json(view, { headers: { "Cache-Control": "no-store" } });
}
