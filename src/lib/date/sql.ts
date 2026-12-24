import { Prisma } from "@prisma/client";

/**
 * Ham SQL'de gün sınırı. Date parametresi timestamptz olarak gider ve `date`
 * sütunuyla sunucunun saat diliminde karşılaştırılır; UTC olmayan sunucuda
 * dönemin ilk günü düşer. Metin + ::date her saat diliminde aynı sonucu verir.
 */
export function sqlDate(ymd: string): Prisma.Sql {
  return Prisma.sql`${ymd}::date`;
}
