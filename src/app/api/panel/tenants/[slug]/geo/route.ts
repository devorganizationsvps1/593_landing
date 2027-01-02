import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { istanbulYmd, isValidYmd, ymdToUtcDate } from "@/lib/date/tr";
import { audit } from "@/lib/panel/audit";
import { loadGeoState } from "@/lib/panel/geo-store";
import {
  GEO_MAX_QUESTIONS,
  checkInputError,
  isGeoPlatform,
  isMonth,
  parseCompetitors,
  type GeoCheckInput,
} from "@/lib/panel/geo-visibility";
import { requirePermissionApi } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ slug: string }> };

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function open(ctx: Ctx) {
  const { session, error } = await requirePermissionApi("brands.edit");
  if (error || !session) return { error: error ?? fail("Forbidden", 403) };
  const { slug } = await ctx.params;
  const tenant = await prisma.tenant.findUnique({
    where: { slug: decodeURIComponent(slug).trim().toLowerCase() },
    select: { id: true, name: true },
  });
  if (!tenant) return { error: fail("Marka bulunamadı", 404) };
  return { session, tenant, error: null };
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

/** POST — soru ekle (`questions`: satır satır metin) veya yapılan iş ekle (`date`, `title`). */
export async function POST(request: Request, ctx: Ctx) {
  const o = await open(ctx);
  if (o.error) return o.error;
  const { session, tenant } = o;
  const body = await readBody(request);
  if (!body) return fail("JSON gerekli");

  if (typeof body.questions === "string") {
    const texts = [
      ...new Set(body.questions.split("\n").map((t) => t.trim().replace(/\s+/g, " ")).filter(Boolean)),
    ];
    if (texts.length === 0) return fail("En az bir soru yazın");
    if (texts.some((t) => t.length > 200)) return fail("Soru en fazla 200 karakter olabilir");
    const existing = await prisma.geoQuestion.findMany({
      where: { tenantId: tenant.id },
      select: { text: true, active: true, position: true },
    });
    const active = new Set(existing.filter((q) => q.active).map((q) => q.text));
    if (new Set([...active, ...texts]).size > GEO_MAX_QUESTIONS) {
      return fail(`En fazla ${GEO_MAX_QUESTIONS} soru takip edilebilir`);
    }
    const start = Math.max(-1, ...existing.map((q) => q.position)) + 1;
    // Takipten çıkarılan soru yeniden eklenirse geçmişiyle birlikte geri gelir.
    await prisma.$transaction(
      texts.map((text, i) =>
        prisma.geoQuestion.upsert({
          where: { tenantId_text: { tenantId: tenant.id, text } },
          create: { tenantId: tenant.id, text, position: start + i },
          update: { active: true },
        }),
      ),
    );
    await audit(session, {
      action: "geo.question_add",
      entity: "geo",
      entityId: tenant.id,
      tenantId: tenant.id,
      summary: `${tenant.name}: ${texts.length} GEO sorusu eklendi`,
      after: { texts },
    });
  } else {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const date = typeof body.date === "string" ? body.date : "";
    if (!title || title.length > 120) return fail("Yapılan işi yazın (en fazla 120 karakter)");
    if (!isValidYmd(date) || date > istanbulYmd()) return fail("Bugün veya daha eski bir tarih seçin");
    const row = await prisma.geoAction.create({
      data: { tenantId: tenant.id, title, date: ymdToUtcDate(date) },
    });
    await audit(session, {
      action: "geo.action_add",
      entity: "geo",
      entityId: row.id,
      tenantId: tenant.id,
      summary: `${tenant.name}: GEO işi eklendi (${title})`,
      after: { title, date },
    });
  }
  return NextResponse.json({ state: await loadGeoState(tenant.id) }, { status: 201 });
}

/** PUT — bir ay ve platformun sonuçları. `runs` null olan sorunun kaydı silinir. */
export async function PUT(request: Request, ctx: Ctx) {
  const o = await open(ctx);
  if (o.error) return o.error;
  const { session, tenant } = o;
  const body = await readBody(request);
  if (!body) return fail("JSON gerekli");
  const { month, platform, rows } = body;
  if (!isMonth(month) || month > istanbulYmd().slice(0, 7)) return fail("Geçersiz ay");
  if (!isGeoPlatform(platform)) return fail("Geçersiz platform");
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 200) return fail("Kaydedilecek sonuç yok");

  const save: GeoCheckInput[] = [];
  const clear: string[] = [];
  for (const raw of rows as unknown[]) {
    const r = (raw ?? {}) as Record<string, unknown>;
    if (typeof r.questionId !== "string") return fail("Geçersiz soru");
    if (r.runs == null) {
      clear.push(r.questionId);
      continue;
    }
    const input: GeoCheckInput = {
      questionId: r.questionId,
      runs: r.runs as number,
      mentions: r.mentions as number,
      citations: r.citations as number,
      competitors: parseCompetitors(typeof r.competitors === "string" ? r.competitors : ""),
    };
    const invalid = checkInputError(input);
    if (invalid) return fail(invalid);
    save.push(input);
  }
  const ids = [...new Set([...save.map((r) => r.questionId), ...clear])];
  const owned = await prisma.geoQuestion.count({ where: { tenantId: tenant.id, id: { in: ids } } });
  if (owned !== ids.length) return fail("Soru bulunamadı", 404);

  const monthDate = ymdToUtcDate(`${month}-01`);
  const authorEmail = session.user.email?.toLowerCase() ?? null;
  await prisma.$transaction([
    prisma.geoCheck.deleteMany({ where: { month: monthDate, platform, questionId: { in: clear } } }),
    ...save.map(({ questionId, ...data }) =>
      prisma.geoCheck.upsert({
        where: { questionId_month_platform: { questionId, month: monthDate, platform } },
        create: { questionId, month: monthDate, platform, authorEmail, ...data },
        update: { authorEmail, ...data },
      }),
    ),
  ]);
  await audit(session, {
    action: "geo.checks_save",
    entity: "geo",
    entityId: tenant.id,
    tenantId: tenant.id,
    summary: `${tenant.name}: GEO ölçümü kaydedildi (${month}, ${platform})`,
    after: { month, platform, saved: save.length, cleared: clear.length },
  });
  return NextResponse.json({ state: await loadGeoState(tenant.id) });
}

/** DELETE ?question= | ?action= — ölçümü olan soru silinmez, takipten çıkarılır. */
export async function DELETE(request: Request, ctx: Ctx) {
  const o = await open(ctx);
  if (o.error) return o.error;
  const { session, tenant } = o;
  const params = new URL(request.url).searchParams;
  const questionId = params.get("question");
  const actionId = params.get("action");

  if (questionId) {
    const q = await prisma.geoQuestion.findFirst({
      where: { id: questionId, tenantId: tenant.id },
      select: { text: true, _count: { select: { checks: true } } },
    });
    if (!q) return fail("Soru bulunamadı", 404);
    if (q._count.checks > 0) {
      await prisma.geoQuestion.update({ where: { id: questionId }, data: { active: false } });
    } else {
      await prisma.geoQuestion.delete({ where: { id: questionId } });
    }
    await audit(session, {
      action: "geo.question_remove",
      entity: "geo",
      entityId: questionId,
      tenantId: tenant.id,
      summary: `${tenant.name}: GEO sorusu takipten çıkarıldı (${q.text})`,
    });
  } else if (actionId) {
    const { count } = await prisma.geoAction.deleteMany({ where: { id: actionId, tenantId: tenant.id } });
    if (count === 0) return fail("Kayıt bulunamadı", 404);
    await audit(session, {
      action: "geo.action_remove",
      entity: "geo",
      entityId: actionId,
      tenantId: tenant.id,
      summary: `${tenant.name}: GEO işi silindi`,
    });
  } else {
    return fail("Silinecek kayıt belirtilmedi");
  }
  return NextResponse.json({ state: await loadGeoState(tenant.id) });
}
