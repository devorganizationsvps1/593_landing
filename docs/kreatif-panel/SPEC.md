# Kreatif Analiz Paneli — Geliştirme Spesifikasyonu

> **Claude için not:** Bu dosya, mevcut admin paneline eklenecek "Kreatif Analiz" modülünün tam tarifidir. `ekranlar/` klasöründeki 12 ekran görüntüsü referans tasarımdır. Her ekranı **yerleşim, bileşenler ve etkileşim olarak birebir** uygula. Önce aşağıdaki "Çalışma kuralları" bölümünü oku, sonra "Uygulama sırası"nı takip et.

---

## 0. Çalışma kuralları (Claude Code için)

1. **Önce mevcut projeyi incele.** Admin panelin dilini, framework'ünü, veritabanını, auth yapısını ve tasarım bileşenlerini tespit et. Yeni modülü bu yapının içine kur. Stack değiştirme, yeni framework ekleme gibi büyük kararlar için önce sor.
2. **Ekranlar referanstır, marka değildir.** Ekran görüntüleri Motion ve Superads adlı araçlardan alındı. Yerleşimi, bileşen sırasını, etkileşimi aynen al; ama logo, marka adı ve ürün isimlerini kopyalama. Renkler ve yazı tipi mevcut admin panelin tasarım sisteminden gelsin.
3. **Arayüz dili Türkçe.** Bütün etiketler "Ek A: Türkçe terim sözlüğü"ndeki karşılıklarla yazılsın. Makine çevirisi gibi duran ifadeler ("Harcamak", "Puanı dönüştür") kullanılmasın.
4. **Kod içi isimler İngilizce** (tablo, alan, fonksiyon adları).
5. **Meta API alan adlarını uygulamadan önce güncel Graph API dokümantasyonundan doğrula.** Bu dosyadaki alan adları rehberdir; API sürümü değişmiş olabilir.
6. **Kapsam dışına çıkma.** "Bölüm 9: Sonraki aşama" maddeleri bu iş paketinde YAPILMAYACAK. Sadece arayüzde yer tutucu gerekiyorsa belirtildiği gibi bırak.
7. Her ekranı bitirince ilgili ekran görüntüsüyle yan yana kontrol et; eksik bileşen kalmasın.

---

## 1. Amaç ve kapsam

Ajansın yönettiği müşterilerin Meta (ilk aşama), Google Ads ve TikTok (sonraki aşama) reklam hesaplarındaki **kreatiflerin** (video, görsel, metin) performansını tek panelde görmek, karşılaştırmak ve gruplamak.

**Bu iş paketinde yapılacaklar:**

- Meta reklam verisinin otomatik senkronizasyonu
- Kreatif kütüphanesi ve otomatik kreatif arşivi
- Rapor ekranları: kart (grid), grafik + tablo, video tablosu, statik analiz, metin analizi, kategorizasyon
- Kreatif detay penceresi (önizleme, indirme, performans, demografi, notlar)
- Şeffaf puanlama sistemi (kanca, tutma, tıklama, dönüşüm)
- Müşteriye göre metrik setleri

**Platform mimarisi:** Veri katmanı platformdan bağımsız yazılsın (`PlatformAdapter` arayüzü). İlk adaptör Meta. Google ve TikTok aynı arayüzle sonradan eklenecek. Arayüzdeki platform seçici şimdiden olsun (sadece Meta aktif).

---

## 2. Veri kaynağı: Meta Marketing API

### 2.1 Bağlantı
- Her müşteri bir veya birden fazla reklam hesabına (`act_XXXX`) bağlanır.
- Token'lar veritabanında **şifreli** saklanır (AES-256 veya projenin mevcut şifreleme yöntemi). Token süresi dolarsa panelde "Bağlantı koptu" uyarısı gösterilir.
- API çağrıları kuyruk üzerinden yapılır. Rate limit başlıkları (`X-Business-Use-Case-Usage`, `X-Ad-Account-Usage`) okunur, limite yaklaşınca yavaşlanır, hata alınca geri çekilerek (exponential backoff) tekrar denenir.

### 2.2 Senkronize edilecek veriler

| Veri | Kaynak | Sıklık |
| --- | --- | --- |
| Kampanya / reklam seti / reklam listesi ve durumları | `/{ad_account}/campaigns`, `/adsets`, `/ads` | Saatlik |
| Kreatif bilgisi (metin, başlık, görsel, video id, küçük resim, CTA, bağlantı) | `/{ad}?fields=creative{...}`, `object_story_spec`, `asset_feed_spec` | Yeni reklamda + günlük |
| Günlük reklam metrikleri | `/{ad_account}/insights?level=ad&time_increment=1` | Saatlik (son 3 gün), gecelik (son 28 gün yeniden) |
| Yaş + cinsiyet kırılımı | aynı uç, `breakdowns=age,gender` | Günlük |
| Yerleşim kırılımı | `breakdowns=publisher_platform,platform_position` | Günlük |
| Reklam önizlemesi | `/{ad}/previews?ad_format=...` | Detay penceresi açıldığında, önbellekli |
| Reklam yorumları | `effective_object_story_id` üzerinden gönderi yorumları | Günlük |
| Video dosyası | `/{video_id}?fields=source` | Arşiv işi (Bölüm 7) |

### 2.3 Çekilecek insight alanları (rehber)
`spend, impressions, reach, frequency, clicks, inline_link_clicks, outbound_clicks, outbound_clicks_ctr, inline_link_click_ctr, cost_per_inline_link_click, cpm, actions, action_values, cost_per_action_type, purchase_roas, video_play_actions, video_thruplay_watched_actions, video_p25_watched_actions, video_p50_watched_actions, video_p75_watched_actions, video_p95_watched_actions, video_p100_watched_actions, video_avg_time_watched_actions`

3 saniyelik video izlenmesi `actions` içindeki `video_view` tipinden alınır.

---

## 3. Veri modeli

```
Client                 id, name, type ('service' | 'ecommerce' | 'leadgen' | 'app'),
                       primary_result_action (ör. 'onsite_conversion.messaging_conversation_started_7d',
                       'lead', 'purchase'), currency, score_settings (json), category_rules (json)
AdAccountConnection    id, client_id, platform ('meta'|'google'|'tiktok'), external_account_id,
                       encrypted_token, status, last_synced_at
Campaign / AdSet / Ad  id, external_id, parent_id, name, status, objective, created_time
Creative               id, client_id, external_creative_id, type ('video'|'image'|'carousel'),
                       thumbnail_url, archived_file_url, archived_at, duration_sec,
                       primary_text, headline, cta_type, link_url, hash (aynı kreatifi gruplamak için)
AdCreativeLink         ad_id, creative_id
DailyAdMetric          ad_id, date, spend, impressions, reach, frequency, link_clicks,
                       outbound_clicks, video_3s_views, thruplays, p25, p50, p75, p95, p100,
                       avg_watch_time, results (json: action_type → count), result_values (json)
DemographicMetric      ad_id, date, age, gender, impressions, spend, link_clicks, results
CreativeNote           id, creative_id, user_id, body, created_at
SavedReport            id, client_id, name, folder, config (json: tarih, gruplama, filtreler,
                       metrikler, görünüm, sıralama), is_preset, published (bool)
```

**Gruplama:** Aynı görsel/video birden fazla reklamda kullanılabilir. "Kreatife göre grupla" seçildiğinde aynı `Creative.hash` taşıyan reklamların metrikleri toplanır ve kartta "3 reklam" gibi sayı gösterilir (bkz. ekran 02, 11, 12).

---

## 4. Metrik ve puan hesapları

### 4.1 Ham metrikler

| Kod | Türkçe etiket | Formül |
| --- | --- | --- |
| spend | Harcama | toplam spend |
| impressions | Gösterim | toplam |
| reach | Erişim | toplam |
| frequency | Sıklık | impressions / reach |
| link_clicks | Bağlantı tıklaması | inline_link_clicks |
| link_ctr | Bağlantı TO | link_clicks / impressions |
| outbound_ctr | Dış bağlantı TO | outbound_clicks / impressions |
| cpc_link | Tıklama başı maliyet | spend / link_clicks |
| cpm | Bin gösterim maliyeti | spend / impressions × 1000 |
| hook_rate | Kanca oranı (thumbstop) | video_3s_views / impressions |
| hold_rate | Tutma oranı | thruplays / video_3s_views |
| thruplays | ThruPlay | toplam |
| results | Sonuç | Client.primary_result_action sayısı |
| cost_per_result | Sonuç başı maliyet | spend / results |
| cvr | Dönüşüm oranı | results / link_clicks |
| roas | ROAS | purchase value / spend (sadece e-ticaret) |
| aov | Sepet ortalaması | purchase value / purchases (sadece e-ticaret) |
| see_more_rate | "Devamını gör" oranı | Meta'dan geliyorsa; yoksa sütun gizlenir |

### 4.2 Puanlar (0–100)

Puanlar **şeffaf** olacak. Her puan, aynı müşterinin son 90 gündeki aynı formattaki (video ile video, görsel ile görsel) kreatiflerine göre **yüzdelik sıra** (percentile rank) olarak hesaplanır.

| Puan | Hangi ham metrikten | Hangi kreatiflerde |
| --- | --- | --- |
| Kanca puanı | hook_rate | sadece video |
| Tutma puanı | hold_rate | sadece video |
| Tıklama puanı | link_ctr | tümü |
| Dönüşüm puanı | cvr (müşterinin ana sonucuna göre) | tümü |

- **Yetersiz veri eşiği:** Gösterim < 1.000 veya harcama < müşteri ayarındaki minimum (varsayılan 250 TL) ise puan yerine gri renkte **"Yetersiz veri"** yazılır (bkz. ekran 11, son kart).
- **Renk:** 0–39 kırmızı, 40–59 sarı, 60–100 yeşil. Puanın yanında yatay ince çubuk + sayı (bkz. ekran 01, 08, 12).
- **Açıklama kutusu (tooltip):** Puanın üzerine gelince şu yazar (ekran 10'daki kutunun yerine, daha açık hali):
  `Tıklama puanı: 75 — Bağlantı TO %0,86. Bu müşterinin son 90 gündeki görsellerinin %75'inden iyi.`
- **Ortalamaya göre fark:** Tablo hücresinin üzerine gelince `Ortalamadan -%2` (kırmızı) / `+%12` (yeşil) yazar (ekran 12).
- Ayarlardan eşikler ve kıyas dönemi müşteri bazında değiştirilebilir.

### 4.3 Müşteri tipine göre metrik setleri

Bir metrik o müşteri için anlamsızsa **gösterilmez** (ROAS = 0 ya da hep boş kalan sütunlar olmayacak).

| Müşteri tipi | Varsayılan kart metrikleri |
| --- | --- |
| Hizmet (kuaför, klinik vb.) | Harcama, Bağlantı TO, Sonuç (mesaj/randevu), Sonuç başı maliyet, Kanca puanı, Tıklama puanı |
| E-ticaret | ROAS, Harcama, Bağlantı TO, Satın alma, Kanca puanı, Tıklama puanı |
| Form / lead | Harcama, Bağlantı TO, Form, Form başı maliyet, Tıklama puanı, Dönüşüm puanı |

Kullanıcı her raporda metrikleri "+ Metrik ekle" ile değiştirebilir.

---

## 5. Genel yerleşim (tüm rapor ekranları)

Referans: **ekran 01, 07, 11**.

**Sol menü**
- En üstte **müşteri seçici** (müşteri adı + açılır liste).
- Ana bağlantılar: Ana sayfa, Liderlik tablosu, Mesaj temaları, Rapor oluştur.
- **Klasörler** başlığı + arama + yeni klasör butonu.
- "Raporlar" klasörü altında hazır raporlar (emoji ikonlarıyla, ekran 01'deki gibi):
  En iyi kreatifler · Tüm aktif reklamlar · Yeni yayınlananlar · En iyi kancalar · En çok tıklananlar · En iyi metinler · Reklam türü karşılaştırması · Açılış sayfası analizi · Video analizi · Statik analiz · Reklam uzunluğu karşılaştırması · Haftalık trendler · Kategorizasyon raporu
- Alt köşede arka plan işi göstergesi (ör. "Kreatifler etiketleniyor").

**Üst çubuk**
- Rapor adı (solda).
- Sağda: "X saat önce güncellendi" + yenile butonu · platform seçici (Meta ikonu + açılır liste) · Kaydet · **Raporu paylaş** (siyah ana buton) · "…" menüsü.
- Rapor adının altında tek satırlık rapor açıklaması (ekran 07).

**Rapor araç çubuğu**
- Tarih aralığı seçici (Son 7 / 14 / 30 gün, Bu ay, Özel).
- "Gruplama" açılır listesi: Kreatif · Reklam · Reklam seti · Metin · Başlık · Açılış sayfası.
- Filtre çipleri: ör. `Reklam türü: Video ✕` + "Filtre ekle".
- **AI soru çipleri** (yuvarlak gri butonlar): "Bana her şeyi sor", "Kazananlardaki ortak noktaları bul", "Test planı ver", "Hangi reklamları kapatmalıyım?". → Bu iş paketinde **arayüz olarak konacak**, tıklanınca "Yakında" bildirimi gösterecek (bkz. Bölüm 9).

**Metrik çubuğu** (ekran 01, 02)
- "+ Metrik ekle" butonu.
- Seçili metrikler **numaralı ve renkli çipler**: `1 ROAS`, `2 Harcama`, `3 Kanca puanı`… Sürükle-bırak ile sıralanır. Bu numara ve renkler grafikte ve tabloda aynen kullanılır.
- Sağda: ayarlar (dişli) + görünüm değiştirici: **Kart (grid) · Bar grafik · Çizgi grafik**.

**Raporu paylaş:** Müşteriye salt okunur bağlantı üretir. Rapor taslak/yayında durumu taşır (ekran 11: "Yayınlanmadı").

---

## 6. Ekranlar

### 6.1 Kart görünümü (grid) — ekran 01
- 4 sütunlu kart ızgarası (geniş ekranda), dikey kreatif önizlemesi.
- Video kartında: oynatma butonu ortada, sağ üstte ses kapat + tam ekran butonları, sol altta `Video` / `Görsel` rozeti. Kartın üzerine gelince video sessiz oynamaya başlar.
- Kartın altında: reklam/kreatif adı (tek satır, taşarsa `…`), seçili metrikler satır satır: etiket solda, değer sağda gri kutu içinde; puanlarda renkli çubuk + sayı.
- Karta tıklayınca **kreatif detay penceresi** açılır (6.4).

### 6.2 Grafik + tablo görünümü — ekran 02
**Üst kısım: gruplanmış bar grafik**
- Her kreatif için seçili metrikler yan yana bar. Barların üstünde değer etiketi (`₺12,5 B`, `%2,65`).
- Farklı birimler (TL, %) için her metrik kendi ölçeğinde normalize edilir; etiket gerçek değeri gösterir.
- Her bar grubunun altında kreatifin **küçük resmi**; resmin çerçeve rengi tablodaki satırın rengiyle aynı. Altında kısaltılmış ad.

**Alt kısım: tablo**
- Üstte: görünüm seçici ("Özel" — kayıtlı tablo görünümleri), "Tablo ayarları", "+ Ölçüt ekle".
- İlk sütunda renkli onay kutusu; başlıkta "8 reklam grubu seçildi". **Seçili satırlar grafikte gösterilir**, seçim kaldırılınca grafikten çıkar. En fazla 10 seçim.
- Sütunlar: küçük resim + ad + "3 reklam" · Lansman tarihi · Etiketler · seçili metrikler (numaralı başlıklarla).
- Sütun başlığına tıklayınca sıralama. Her metrik sütunundaki en iyi değer hafif yeşil zeminle vurgulanır.
- Puan sütunlarında çubuk + sayı.

**Çizgi grafik görünümü:** Aynı seçili kreatiflerin seçili metriğinin günlük seyri (bir çizgi = bir kreatif, renkler tabloyla aynı).

### 6.3 Reklam önizlemesi ve indirme — ekran 03
- Reklam, yayındaki görünümüyle önizlenir: sayfa logosu + adı, "Sponsorlu", ana metin (üç satır, taşan `…`), video/görsel, "Instagram profilini gör" butonu.
- Önizlemenin altında iki kontrol:
  - **Yerleşim seçici** (Meta ikonu + "Akış ▾"): Akış, Hikaye, Reels, Instagram Akış… Meta `/previews` ucundaki formatlara göre.
  - **İndirme menüsü** (⤓ ▾): `Küçük resmi kopyala` · `Kreatifi indir` (orijinal dosya, arşivden) · `GIF olarak indir` (ilk 5 sn, ffmpeg ile sunucuda üretilir).

### 6.4 Kreatif detay penceresi — ekran 04, 05, 06
Tam ekrana yakın modal.

**Üst çubuk:** reklam adı + soluk renkte reklam ID'si · sağda tarih seçici ("Bu ay ▾") · **Bağlantıyı kopyala** (siyah buton, bu pencerenin doğrudan URL'si) · kapat (✕).

**Sol yarı:** 6.3'teki önizleme + yerleşim seçici + indirme menüsü.

**Sağ yarı: sekmeler** — Genel bakış · Performans · Reklam yorumları · Transkript · Notlar

- **Performans sekmesi (ekran 04, 05):**
  - **Cinsiyet ve yaş kırılımı:** başlık + metrik seçici (Gösterim ▾ / Harcama / Bağlantı tıklaması / Sonuç). Yaş grupları (18-24, 25-34, 35-44, 45-54, 55-64, 65+) yatayda; her grupta Erkek (mor) ve Kadın (mavi) yan yana yuvarlak köşeli bar, üstte değer. Üzerine gelince kutu: yaş grubu + Erkek/Kadın değerleri. Üstte renk açıklaması.
  - **Performans metrikleri:** başlık + "Özel ▾" seçici. Etiket solda, değer sağda alt alta liste. Müşteri tipine göre varsayılan set (4.3).
- **Genel bakış sekmesi:** kreatif özet kartı: tür, süre, ilk yayın tarihi, kullanıldığı reklam/kampanya listesi, dört puan, kategori rozeti (Kazanan / Kaybeden / Yeni / Ölçeklenen).
- **Reklam yorumları sekmesi:** gönderinin yorumları (ad, tarih, metin), en yeniler üstte.
- **Transkript sekmesi:** Bu iş paketinde boş durum: "Transkript yakında". (Bölüm 9.)
- **Notlar sekmesi (ekran 06):** Boşken ortada simge + "Henüz not yok — İçgörüleri, fırsatları ve öğrendiklerinizi buraya kaydedin." Altta "Not yazmaya başlayın…" kutusu + gönder (↑) butonu. Notlar yazan kişi ve tarihle listelenir. *(Öncelik düşük; birebir olması şart değil.)*

### 6.5 Metin analizi (En iyi metinler) — ekran 07
**Ekrandaki hali birebir:**
- Gruplama "Metin" seçili. Her kart = bir benzersiz ana metin.
- Kartın üst yarısı gri zemin üzerinde metnin ilk ~6 satırı, taşan `…`.
- Alt yarı: seçili metrikler (ekranda ROAS, Harcama, Bağlantı TO, "Devamını gör" oranı). Değer kutuları iyi/kötü durumuna göre yeşil/gri zemin.
- AI çipleri: "Kazananlarda belirgin örüntüleri bul", "En başarılı metinlerin kısa özetini yaz", "Sırada ne üretmeliyim?" (yer tutucu).

**Eklenecek: kreatif bazlı metin görünümü** (zorunlu)
- Görünüm seçicide ek seçenek: **"Kreatif × metin"** matrisi. Satırlarda kreatifler (küçük resim + ad), sütunlarda metinler (ilk satırı). Her hücrede seçili ana metrik (varsayılan Bağlantı TO), en iyi hücreler yeşil tonla. Boş kombinasyon gri "—".
- Kreatif detay penceresinin Genel bakış sekmesinde: "Bu kreatifle kullanılan metinler" listesi, performans sırasıyla.

### 6.6 Video analizi — ekran 12 (ana görünüm), ekran 08 (kart görünümü)
**Ana görünüm tablo (ekran 12):**
- Üstte "Sütunlar: Özel ▾".
- Sütunlar: Reklam adı (küçük resim + ad + "1 reklam") · ThruPlay · Harcama · Kanca puanı · Tutma puanı · Kanca oranı (thumbstop) · Tıklama · (ekle: Tıklama puanı, Sonuç, Sonuç başı maliyet).
- Sütun başlıklarında renkli onay kutusu (sütunu grafiğe ekler/çıkarır) + sıralama simgesi.
- Puanlar çubuk + sayı; veri yoksa `–`.
- Yüksek değerli hücreler hafif yeşil zemin; üzerine gelince "Ortalamadan ±%X" kutusu.
- Satırın üzerine gelince sağda "…" menüsü: Detayı aç · Kreatifi indir · Notu gör.

**Kart görünümü (ekran 08):** 6.1 ile aynı kart; metrikler: ROAS (müşteri tipine göre), Harcama, Kanca puanı, İzleme/tutma puanı, Tıklama puanı, Dönüşüm puanı.

### 6.7 Statik analiz — ekran 09, 10
- Gruplama + filtre: Reklam türü = Görsel. Kart görünümü (6.1), rozet `Görsel`.
- Metrikler müşteri tipine göre (4.3). **Ekrandaki "ROAS 0", "Satın almak için tıklayın %0", "Puanı dönüştür –" gibi anlamsız satırlar olmayacak.**
- Tıklama puanı açıklama kutusu 4.2'deki şeffaf metinle.
- Az veride "Yetersiz veri".

### 6.8 Kategorizasyon raporu — ekran 11
- Başlık + açıklama: "Bu rapor reklamlarınızı Yeni, Kazanan ve Kaybeden gibi gruplara ayırır. Kurallar düzenlenebilir."
- Araç çubuğu: Hesap seçici · tarih aralığı · "+ Filtre ekle". Sağ üstte "Değişiklikleri geri al", "Kaydet", yayın durumu ("Yayınlanmadı"), "…".
- **Özet kartları** (tek satırda, tıklanabilir — tıklanınca alttaki liste o gruba filtrelenir):

| Kart | Varsayılan kural | Ayarlanabilir |
| --- | --- | --- |
| 🚀 Yeni | İlk yayını son 14 gün içinde | gün sayısı |
| 📈 Ölçeklenen | Harcama > 500 TL | tutar |
| 🏆 Kazananlar | Dönüşüm puanı > 50 **ve** harcama > minimum | puan, tutar |
| 👎 Kaybedenler | Dönüşüm puanı < 30 **ve** harcama > minimum | puan, tutar |

  Her kartta büyük sayı + grup adı + kuralın kısa yazısı (taşarsa `…`, üzerine gelince tamamı).
- Kuralların düzenlenmesi: kart üzerinde "Kuralı düzenle" → basit form (metrik, operatör, değer; VE ile çoklu koşul). Kurallar müşteri bazında saklanır.
- Altta: "Sütunlar: Özel ▾" · "Sırala: Harcama ▾" · filtre simgesi · "Galeri ▾" (Galeri / Tablo).
- Galeri kartları: küçük resim + `Video`/`Görsel` rozeti + kreatif adı + "6 reklam" + Harcama, Tıklama, Kanca puanı, Tıklama puanı.

---

## 7. Otomatik kreatif arşivi (zorunlu)

- Senkron işi yeni bir kreatif gördüğünde orijinal dosyayı (video `source`, görsel `image_url` en yüksek çözünürlük) indirip projenin nesne depolamasına (S3 / R2 / mevcut depolama) kopyalar. `Creative.archived_file_url` doldurulur.
- İlk bağlantıda geçmişteki tüm kreatifler için toplu arşiv işi çalışır (kuyrukta, yavaş, rate limit'e uygun).
- "Kreatifi indir" butonu her zaman arşivdeki dosyayı verir; reklam silinse veya hesap kapansa da dosya kalır.
- Arşivlenemeyen dosyalar loglanır ve panelde küçük uyarı gösterilir.

---

## 8. Uyarılar (zorunlu, basit sürüm)

Rapor ekranlarında ve kreatif kartında küçük turuncu rozet olarak gösterilecek:

1. **Az bütçeli güçlü kreatif:** Tıklama veya dönüşüm puanı ≥ 70 ama harcaması müşterinin kreatif başı ortalama harcamasının yarısından az.
2. **Çok harcayan zayıf kreatif:** Harcaması ortalamanın 1,5 katından fazla ama tıklama/dönüşüm puanı < 30.
3. **Amacıyla uyumsuz:** Kampanya amacı Trafik iken Bağlantı TO < %0,3 (eşik ayarlanabilir).

---

## 9. Sonraki aşama — bu pakette YAPILMAYACAK

- AI soru çiplerinin çalışması (LLM entegrasyonu). Şimdilik "Yakında".
- Transkript (videodan yazıya; sonra Whisper vb. ile).
- Kreatif etiketleme (kanca tipi, fiyat yazısı, CTA tipi) ve etiket bazlı analiz.
- Google Ads ve TikTok adaptörleri.
- Kampanya açma / durdurma / bütçe değiştirme (yazma işlemleri).
- AI ile kreatif ve metin üretimi (Higgsfield vb.).
- "Yoruluyor" kategorisi, haftalık e-posta/WhatsApp özeti.
- İzlenme eğrisi grafiği (video saniye bazlı kopma).

---

## 10. Uygulama sırası

1. Projeyi incele, bu modülün nereye ve nasıl ekleneceğine dair kısa bir plan yaz, onay al.
2. Veri modeli + migration'lar.
3. `PlatformAdapter` arayüzü + Meta adaptörü + kuyruk işleri (senkron, rate limit, backoff).
4. Metrik ve puan servisi (Bölüm 4) + birim testleri (yüzdelik sıra, yetersiz veri, müşteri tipi setleri).
5. Genel yerleşim (Bölüm 5).
6. Kart görünümü (6.1) → grafik + tablo (6.2) → detay penceresi (6.3, 6.4).
7. Video tablosu (6.6) → statik (6.7) → metin + matris (6.5) → kategorizasyon (6.8).
8. Kreatif arşivi (7) ve uyarılar (8).
9. Her ekranı ilgili ekran görüntüsüyle karşılaştır, farkları listele ve düzelt.

## 11. Kabul kriterleri (genel)

- [ ] 12 ekran görüntüsündeki her bileşen panelde karşılığıyla var (Bölüm 9 hariç).
- [ ] Hiçbir kartta müşteri tipi için anlamsız metrik (hep 0 / boş) görünmüyor.
- [ ] Her puanın üzerine gelince ham değer ve kıyas açıklaması görünüyor.
- [ ] Az veride "Yetersiz veri" yazıyor.
- [ ] Grafik ile tablo renkleri ve seçimleri senkron.
- [ ] Kreatif indirildiğinde dosya arşivden geliyor; reklam silinse bile indirilebiliyor.
- [ ] Rapor kaydedilip müşteriyle salt okunur bağlantıyla paylaşılabiliyor.
- [ ] Arayüzde makine çevirisi ifade yok; Ek A'daki terimler kullanılıyor.
- [ ] Token'lar şifreli; bağlantı koparsa panel uyarıyor.

---

## Ek A: Türkçe terim sözlüğü

| İngilizce / ekrandaki | Panelde kullanılacak |
| --- | --- |
| Amount spent / Spend / "Harcamak" | Harcama |
| Impressions | Gösterim |
| Reach | Erişim |
| Frequency | Sıklık |
| Link clicks | Bağlantı tıklaması |
| CTR (link click) | Bağlantı TO |
| CTR (outbound) | Dış bağlantı TO |
| CPC (link) | Tıklama başı maliyet |
| CPM | Bin gösterim maliyeti |
| CPA / Cost per result | Sonuç başı maliyet |
| Hook rate / Thumbstop | Kanca oranı |
| Hook score / "Kanca puanı" | Kanca puanı |
| Hold score / "Skoru izle" | Tutma puanı |
| Click score | Tıklama puanı |
| Conversion score / "Puanı dönüştür" | Dönüşüm puanı |
| ThruPlay | ThruPlay |
| See more rate | "Devamını gör" oranı |
| Purchase value | Satın alma değeri |
| AOV | Sepet ortalaması |
| Insufficient data | Yetersiz veri |
| Top Copy / "Üst Kopya" | En iyi metinler |
| Top Hooks / "Üst Kancalar" | En iyi kancalar |
| Messaging themes | Mesaj temaları |
| Leaderboard | Liderlik tablosu |
| Share report | Raporu paylaş |
| Placement: Feed / Stories / Reels | Yerleşim: Akış / Hikaye / Reels |

## Ek B: Ekran görüntüleri dizini

| Dosya | Ne gösteriyor | Bölüm |
| --- | --- | --- |
| ekranlar/01-kreatif-grid.png | Genel yerleşim, sol menü, araç çubuğu, AI çipleri, metrik çipleri, video kartları | 5, 6.1 |
| ekranlar/02-karsilastirma-grafik-tablo.png | Gruplanmış bar grafik + seçilebilir tablo | 6.2 |
| ekranlar/03-reklam-onizleme-indirme.png | Reklam önizlemesi, yerleşim seçici, indirme menüsü | 6.3 |
| ekranlar/04-kreatif-detay-performans.png | Detay penceresi, sekmeler, cinsiyet/yaş grafiği + tooltip | 6.4 |
| ekranlar/05-kreatif-detay-metrikler.png | Performans metrikleri listesi | 6.4 |
| ekranlar/06-kreatif-detay-notlar.png | Notlar sekmesi | 6.4 |
| ekranlar/07-metin-analizi.png | Metin kartları | 6.5 |
| ekranlar/08-video-analizi-kartlar.png | Video kartları ve dört puan | 6.6 |
| ekranlar/09-statik-analiz.png | Görsel kartları (metrik sorunları burada) | 6.7 |
| ekranlar/10-puan-aciklama-tooltip.png | Puan açıklama kutusu | 4.2, 6.7 |
| ekranlar/11-kategorizasyon-raporu.png | Kategori özet kartları + galeri, "Yetersiz veri" | 6.8 |
| ekranlar/12-video-tablo.png | Video analizi tablo görünümü (ana görünüm) | 6.6 |
