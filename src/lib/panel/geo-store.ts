import { prisma } from "@/lib/db";
import { isGeoPlatform, type GeoState } from "@/lib/panel/geo-visibility";

/** Markanın soru seti, ölçümleri ve yapılan işleri. */
export async function loadGeoState(tenantId: string): Promise<GeoState> {
  const [questions, actions] = await Promise.all([
    prisma.geoQuestion.findMany({
      where: { tenantId },
      include: { checks: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    }),
    prisma.geoAction.findMany({ where: { tenantId }, orderBy: { date: "desc" } }),
  ]);
  return {
    questions: questions.map((q) => ({ id: q.id, text: q.text, active: q.active })),
    checks: questions.flatMap((q) =>
      q.checks.flatMap((c) =>
        isGeoPlatform(c.platform)
          ? [
              {
                questionId: q.id,
                month: c.month.toISOString().slice(0, 7),
                platform: c.platform,
                runs: c.runs,
                mentions: c.mentions,
                citations: c.citations,
                competitors: c.competitors,
              },
            ]
          : [],
      ),
    ),
    actions: actions.map((a) => ({ id: a.id, date: a.date.toISOString().slice(0, 10), title: a.title })),
  };
}
