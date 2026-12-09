import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/panel/audit";
import { requirePermissionApi } from "@/lib/panel/staff-auth";
import {
  coverEditableAfterPublish,
  isSocialPlatform,
  SOCIAL_PLATFORM_LABEL,
  type PublishFormat,
} from "@/lib/social/formats";
import { deleteMedia, isValidMediaKey } from "@/lib/social/media";
import { updateFacebookCover } from "@/lib/social/meta";
import { updateYoutubeThumbnail } from "@/lib/social/youtube";
import { PublishError } from "@/lib/social/types";
import { loadPublishState } from "@/lib/social/state";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST { platform, key } — yayınlanmış videonun kapağını platformda değiştirir
 * (YouTube video, Facebook Reels / video). `key`: POST thumbnail'den dönen anahtar.
 * Başarılıysa hedefin kapağı güncellenir, eski kapak dosyası silinir.
 */
export async function POST(request: Request, ctx: Ctx) {
  const { session, error } = await requirePermissionApi("brands.edit");
  if (error || !session) return error;
  const { id } = await ctx.params;

  let body: { platform?: unknown; key?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON gerekli" }, { status: 400 });
  }
  const { platform, key } = body;
  if (!isSocialPlatform(platform)) return NextResponse.json({ error: "Geçersiz platform" }, { status: 400 });
  if (typeof key !== "string" || !key.endsWith(".jpg") || !isValidMediaKey(key, id)) {
    return NextResponse.json({ error: "Geçersiz kapak" }, { status: 400 });
  }

  const target = await prisma.contentPostTarget.findUnique({
    where: { postId_platform: { postId: id, platform } },
    include: {
      account: true,
      post: { select: { tenantId: true, title: true, media: { select: { kind: true } } } },
    },
  });
  if (!target || target.status !== "published" || !target.externalId) {
    return NextResponse.json({ error: "Yayınlanmış paylaşım bulunamadı" }, { status: 404 });
  }
  const media = target.post.media;
  const singleVideo = media.length === 1 && media[0]!.kind === "video";
  if (!coverEditableAfterPublish(platform, target.format as PublishFormat, singleVideo)) {
    return NextResponse.json(
      {
        error:
          platform === "instagram"
            ? "Instagram, yayınlanmış gönderinin kapağını değiştirmeye izin vermiyor."
            : "Bu paylaşımın kapağı değiştirilemez.",
      },
      { status: 400 },
    );
  }
  const account =
    target.account ??
    (await prisma.socialAccount.findUnique({
      where: { tenantId_platform: { tenantId: target.post.tenantId, platform } },
    }));
  if (!account) return NextResponse.json({ error: "Bu markaya bağlı hesap yok" }, { status: 400 });

  try {
    if (platform === "youtube") await updateYoutubeThumbnail(account, target.externalId, key);
    else await updateFacebookCover(account, target.externalId, key);
  } catch (err) {
    if (!(err instanceof PublishError)) console.error("[cover-update]", err);
    return NextResponse.json(
      { error: err instanceof PublishError ? err.message : "Kapak değiştirilemedi" },
      { status: 502 },
    );
  }

  const old = target.thumbnailKey;
  await prisma.contentPostTarget.update({ where: { id: target.id }, data: { thumbnailKey: key } });
  if (old && old !== key) await deleteMedia(old).catch((e) => console.error("[thumbnail delete]", e));

  await audit(session, {
    action: "content_post.cover_update",
    entity: "content_post",
    entityId: id,
    tenantId: target.post.tenantId,
    summary: `Kapak değiştirildi (${SOCIAL_PLATFORM_LABEL[platform]}): ${target.post.title || id}`,
  });
  return NextResponse.json({ state: await loadPublishState(id) });
}
