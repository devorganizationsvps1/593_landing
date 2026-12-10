-- Reklam seti yapısı: optimizasyon hedefi ve yönlendirme (kontrol analizi yorumu buna göre).
-- Eklemeli; mevcut satırlar boş değerle kalır ve bir sonraki yapı senkronunda dolar.

ALTER TABLE "MetaAdSet" ADD COLUMN "optimizationGoal" TEXT NOT NULL DEFAULT '';
ALTER TABLE "MetaAdSet" ADD COLUMN "destinationType" TEXT NOT NULL DEFAULT '';
