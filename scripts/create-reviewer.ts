/**
 * Platform denetçisi hesabı (ör. TikTok uygulama incelemesi) ve demo markası.
 * Hesap bir müşteri hesabıdır: demo markanın panelinden (<slug>.*) girer, yalnızca
 * demo markayı görür; gerçek müşteri verisine erişemez. (Ajans portalına da girebilir,
 * orada yalnızca Paylaşımlar sayfasını görür.)
 *
 *   npx tsx scripts/create-reviewer.ts
 *   npx tsx scripts/create-reviewer.ts --email x@593emarketing.com --slug demo-marka --name "593 Demo"
 * Yeniden çalıştırmak şifreyi yeniler. İnceleme bitince kapat:
 *   npx tsx scripts/create-reviewer.ts --off
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i === -1 ? undefined : process.argv[i + 1];
  return v && !v.startsWith("--") ? v : fallback;
}

async function main() {
  const root = (process.env.ROOT_DOMAIN || "593emarketing.com").toLowerCase();
  const email = arg("email", `tiktok-review@${root}`).trim().toLowerCase();
  const slug = arg("slug", "demo-marka").trim().toLowerCase();
  const name = arg("name", "593 Demo").trim();

  if (process.argv.includes("--off")) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw new Error(`Kullanıcı yok: ${email}`);
    // Rastgele şifre: hesap marka panelinden de girilemez hale gelir.
    await prisma.user.update({
      where: { id: user.id },
      data: {
        reviewer: false,
        passwordHash: await bcrypt.hash(randomBytes(24).toString("base64url"), 10),
        passwordPlain: null,
      },
    });
    console.log(`${email} → denetçi erişimi kapatıldı, şifre geçersiz kılındı`);
    return;
  }

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`Geçersiz slug: ${slug}`);

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser && existingUser.role !== "client") {
    throw new Error(`${email} bir ekip hesabı (${existingUser.role}); denetçi için ayrı bir e-posta verin.`);
  }

  let tenant = await prisma.tenant.findUnique({ where: { slug } });
  if (!tenant) {
    const maxOrder = await prisma.tenant.aggregate({ _max: { sortOrder: true } });
    tenant = await prisma.tenant.create({
      data: {
        slug,
        name,
        type: "lead",
        metaAccountId: `act_manual_${slug}`,
        // Gizli + tüm entegrasyonlar kapalı: senkron, rapor ve uyarılara girmez.
        visible: false,
        disabledIntegrations: ["meta", "google_ads", "ga4", "gtm", "gsc"],
        sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
        mapping: { create: {} },
        thresholds: { create: {} },
      },
    });
    console.log(`Demo marka oluşturuldu: ${name} (${slug})`);
  } else {
    const [members, posts] = await Promise.all([
      prisma.membership.count({ where: { tenantId: tenant.id, NOT: { user: { email } } } }),
      prisma.contentPost.count({ where: { tenantId: tenant.id } }),
    ]);
    // Var olan gerçek bir markayı yanlışlıkla denetçiye açma.
    if (tenant.visible || members > 0 || (posts > 0 && !existingUser)) {
      throw new Error(
        `"${slug}" zaten kullanılan bir marka (${tenant.name}). Demo için başka bir --slug verin.`,
      );
    }
    console.log(`Demo marka zaten var: ${tenant.name} (${slug})`);
  }

  const password = randomBytes(12).toString("base64url");
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.upsert({
    where: { email },
    create: { email, name: "TikTok Reviewer", role: "client", reviewer: true, passwordHash },
    update: { reviewer: true, passwordHash, passwordPlain: null },
  });
  // Yalnızca demo marka: eski üyelikler varsa düşer.
  await prisma.membership.deleteMany({ where: { userId: user.id, NOT: { tenantId: tenant.id } } });
  await prisma.membership.upsert({
    where: { userId_tenantId: { userId: user.id, tenantId: tenant.id } },
    create: { userId: user.id, tenantId: tenant.id },
    update: {},
  });

  console.log("\nDenetçi hesabı hazır (şifre yalnızca şimdi gösterilir):");
  // Denetçi müşteri gibi marka panelinden girer; alan adı Dokploy'da tanımlı olmalı.
  console.log(`  Giriş:   https://${slug}.${root}/login`);
  console.log(`  E-posta: ${email}`);
  console.log(`  Şifre:   ${password}`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
