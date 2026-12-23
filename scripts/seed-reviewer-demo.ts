/**
 * Denetçi demo markasına örnek paylaşımlar ekler (bkz. scripts/create-reviewer.ts).
 * Her biri görselli, planlanmış bir TikTok fotoğraf paylaşımıdır; otomatik
 * paylaşım kapalıdır, yani hiçbir şey kendiliğinden yayınlanmaz. Denetçi
 * hesabı TikTok'u bağladıktan sonra bunları açıp "Şimdi paylaş" diyebilir.
 *
 *   npx tsx scripts/seed-reviewer-demo.ts              # ekle (zaten varsa dokunmaz)
 *   npx tsx scripts/seed-reviewer-demo.ts --reset      # yayınlanmamış demo içerikleri silip yeniden ekle
 *   npx tsx scripts/seed-reviewer-demo.ts --slug demo-marka
 *   npx tsx scripts/seed-reviewer-demo.ts --preview ./klasor   # yalnızca görselleri diske yaz (veritabanı yok)
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { PrismaClient } from "@prisma/client";
import { s3Delete, s3Enabled, s3Put } from "../src/lib/storage/s3";

/** Demo içerikleri ayırt eden işaret (`ContentPost.brief`). */
const MARK = "[reviewer-demo]";
const W = 1080;
const H = 1920;

type Art = { bg: [string, string]; accent: string; shapes: string };

/** Yazısız, soyut dikey görseller — sunucuda yazı tipi gerektirmez. */
const ART: Art[] = [
  {
    bg: ["#1a1014", "#e91825"],
    accent: "#f4f1ea",
    shapes: `<circle cx="540" cy="820" r="330" fill="none" stroke="#f4f1ea" stroke-width="18"/>
      <circle cx="540" cy="820" r="210" fill="#f4f1ea" opacity="0.92"/>
      <rect x="150" y="1420" width="780" height="14" rx="7" fill="#f4f1ea" opacity="0.7"/>
      <rect x="150" y="1470" width="520" height="14" rx="7" fill="#f4f1ea" opacity="0.4"/>`,
  },
  {
    bg: ["#f4f1ea", "#e8dcc8"],
    accent: "#e91825",
    shapes: `<rect x="170" y="420" width="740" height="740" rx="80" fill="#e91825"/>
      <circle cx="540" cy="790" r="190" fill="#f4f1ea"/>
      <rect x="170" y="1300" width="340" height="340" rx="60" fill="#1a1014"/>
      <rect x="570" y="1300" width="340" height="340" rx="170" fill="#e91825" opacity="0.55"/>`,
  },
  {
    bg: ["#0f1b2d", "#1f4d6b"],
    accent: "#ffd166",
    shapes: `<path d="M0 1250 Q270 1050 540 1250 T1080 1250 V1920 H0 Z" fill="#ffd166" opacity="0.95"/>
      <path d="M0 1450 Q270 1280 540 1450 T1080 1450 V1920 H0 Z" fill="#e91825" opacity="0.9"/>
      <circle cx="780" cy="560" r="150" fill="#ffd166"/>`,
  },
  {
    bg: ["#e91825", "#7a0c14"],
    accent: "#f4f1ea",
    shapes: `<g fill="none" stroke="#f4f1ea" stroke-width="16" opacity="0.9">
        <rect x="190" y="520" width="700" height="880" rx="60"/>
        <path d="M190 1130 L420 880 L600 1060 L720 950 L890 1130"/>
      </g>
      <circle cx="700" cy="740" r="70" fill="#f4f1ea"/>`,
  },
];

async function render(a: Art): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${a.bg[0]}"/><stop offset="1" stop-color="${a.bg[1]}"/>
    </linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>
    ${a.shapes}
    <rect x="60" y="60" width="${W - 120}" height="${H - 120}" rx="48" fill="none" stroke="${a.accent}" stroke-width="6" opacity="0.35"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

type Demo = { title: string; caption: string; inDays: number; hour: number; art: number[] };

const POSTS: Demo[] = [
  {
    title: "New season lookbook",
    caption: "Our new season lookbook is here. Swipe through the first two looks. #593demo #newseason",
    inDays: 1,
    hour: 10,
    art: [0, 1],
  },
  {
    title: "Behind the scenes",
    caption: "A quick look behind the scenes of this week's shoot. #593demo #behindthescenes",
    inDays: 3,
    hour: 14,
    art: [2],
  },
  {
    title: "Weekend opening hours",
    caption: "We are open all weekend, 10:00 to 20:00. See you there. #593demo",
    inDays: 5,
    hour: 11,
    art: [3, 0],
  },
];

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i === -1 ? undefined : process.argv[i + 1];
  return v && !v.startsWith("--") ? v : fallback;
}

/** İstanbul (sabit UTC+3) saatine göre `inDays` gün sonrası. */
function scheduled(inDays: number, hour: number): Date {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(
    new Date(Date.now() + inDays * 86_400_000),
  );
  return new Date(`${ymd}T${String(hour).padStart(2, "0")}:00:00+03:00`);
}

async function store(key: string, body: Buffer): Promise<void> {
  if (s3Enabled()) return s3Put(key, body, "image/jpeg");
  const p = path.join(process.cwd(), "uploads", key);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, body);
}

async function preview(dir: string) {
  await mkdir(dir, { recursive: true });
  for (const [i, a] of ART.entries()) {
    const file = path.join(dir, `demo-${i + 1}.jpg`);
    await writeFile(file, await render(a));
    console.log(file);
  }
}

async function seed() {
  const prisma = new PrismaClient();
  try {
    const slug = arg("slug", "demo-marka").trim().toLowerCase();
    const tenant = await prisma.tenant.findUnique({
      where: { slug },
      include: { memberships: { include: { user: { select: { reviewer: true } } } } },
    });
    if (!tenant) throw new Error(`Marka yok: ${slug} — önce scripts/create-reviewer.ts çalıştırın.`);
    // Gerçek bir markaya demo içerik yazma: yalnızca denetçi hesabının gizli markası.
    if (tenant.visible || !tenant.memberships.some((m) => m.user.reviewer)) {
      throw new Error(`"${slug}" denetçi demo markası değil (${tenant.name}); işlem yapılmadı.`);
    }

    const existing = await prisma.contentPost.findMany({
      where: { tenantId: tenant.id, brief: MARK },
      select: {
        id: true,
        media: { select: { storageKey: true } },
        targets: { select: { status: true } },
      },
    });
    if (existing.length && !process.argv.includes("--reset")) {
      console.log(`${tenant.name}: ${existing.length} demo içerik zaten var. Yenilemek için --reset.`);
      return;
    }
    // Yayınlanmış ya da yayınlanmakta olan içerik silinmez (platformdaki paylaşımın kaydıdır).
    const removable = existing.filter(
      (p) => !p.targets.some((t) => t.status === "published" || t.status === "publishing"),
    );
    for (const p of removable) {
      await prisma.contentPost.delete({ where: { id: p.id } });
      if (s3Enabled()) {
        for (const m of p.media) await s3Delete(m.storageKey).catch(() => {});
      }
    }
    if (removable.length) console.log(`${removable.length} eski demo içerik silindi.`);

    const images = await Promise.all(ART.map(render));
    for (const d of POSTS) {
      const post = await prisma.contentPost.create({
        data: {
          tenantId: tenant.id,
          title: d.title,
          caption: d.caption,
          brief: MARK,
          platform: "tiktok",
          platforms: ["tiktok"],
          scheduledAt: scheduled(d.inDays, d.hour),
          status: "approved",
          // Kendiliğinden paylaşılmaz; denetçi elle paylaşır.
          autoPublish: false,
        },
      });
      for (const [position, idx] of d.art.entries()) {
        const body = images[idx]!;
        const key = `social/${post.id}/${randomBytes(12).toString("hex")}.jpg`;
        await store(key, body);
        await prisma.contentMedia.create({
          data: {
            postId: post.id,
            kind: "image",
            storageKey: key,
            mimeType: "image/jpeg",
            sizeBytes: body.length,
            width: W,
            height: H,
            position,
            originalName: `demo-${idx + 1}.jpg`,
          },
        });
      }
      // Görünürlük bilerek boş: TikTok kuralı gereği kullanıcı paylaşırken seçer.
      await prisma.contentPostTarget.create({
        data: { postId: post.id, platform: "tiktok", format: "photo" },
      });
      console.log(`+ ${d.title} (${d.art.length} görsel)`);
    }
    console.log(`\n${tenant.name}: ${POSTS.length} demo paylaşım eklendi (${s3Enabled() ? "S3" : "yerel disk"}).`);
  } finally {
    await prisma.$disconnect();
  }
}

const previewDir = arg("preview", "");
(previewDir ? preview(previewDir) : seed()).catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
