export type SiteCategory = "Sağlık" | "E-ticaret" | "Mekân" | "Üretim" | "Yazılım";

export type BuiltSite = {
  /** /siteler/<slug>; also the prefix of its captures in /public/works. */
  slug: string;
  brand: string;
  href: string;
  domain: string;
  category: SiteCategory;
  /** One line for lists and cards. */
  note: string;
  /** Opening paragraph of the detail page, also its meta description. */
  lead: string;
  scope: readonly string[];
  highlights: readonly { title: string; desc: string }[];
  /** Captions of the two inner-page captures (<slug>-2, <slug>-3). */
  gallery: readonly [string, string];
};

/**
 * Live sites built by 593. Only describe what can be seen on the site itself:
 * no invented figures, no results we cannot show.
 */
export const builtSites: readonly BuiltSite[] = [
  {
    slug: "mareen",
    brand: "MAREEN",
    href: "https://mareen.com.tr/",
    domain: "mareen.com.tr",
    category: "E-ticaret",
    note: "Eşarp ve şal mağazası",
    lead: "Eşarp ve şal markası MAREEN'in çevrimiçi mağazası. Koleksiyonlar öne çıkıyor, sepetten kargoya kadar her adım aynı sade dilde ilerliyor.",
    scope: ["Mağaza tasarımı", "Yazılım", "Ödeme ve kargo", "WordPress'ten taşıma"],
    highlights: [
      {
        title: "Koleksiyona göre alışveriş",
        desc: "Ürünler koleksiyona ve renge göre süzülüyor. Ziyaretçi isterse büyük görsellerle, isterse sık ızgarayla geziyor.",
      },
      {
        title: "Üyeliksiz sipariş",
        desc: "Üye olmadan satın almak mümkün. Üye olan müşteri siparişini, favorilerini ve iade talebini hesabından takip ediyor.",
      },
      {
        title: "Kesintisiz taşıma",
        desc: "Mağaza WordPress'ten yeni altyapıya geçti. Ürün adresleri ve üyelerin şifreleri aynı kaldı.",
      },
    ],
    gallery: ["Desenli şal kategorisi", "Sayfiye koleksiyonu"],
  },
  {
    slug: "suare-davet",
    brand: "Suare Davet",
    href: "https://suaredavet.co/",
    domain: "suaredavet.co",
    category: "Mekân",
    note: "Düğün ve davet salonları",
    lead: "Tuzla'daki düğün ve davet salonlarının sitesi. Çift salonu geziyor, kendi davetine uygun sayfayı buluyor ve teklifini kısa bir sohbetle istiyor.",
    scope: ["Web tasarım", "Yazılım", "Teklif formu", "İçerik yönetimi"],
    highlights: [
      {
        title: "Sohbet gibi ilerleyen teklif formu",
        desc: "Uzun bir form yerine sorular sırayla geliyor: davet türü, tarih, davetli sayısı ve iletişim.",
      },
      {
        title: "Her davete ayrı sayfa",
        desc: "Düğün, kına, nişan, söz, sünnet ve doğum günü kendi görselleri ve anlatımıyla duruyor.",
      },
      {
        title: "Salon ekibi güncelliyor",
        desc: "Salonlar, galeri, blog ve sık sorulan sorular yönetim ekranından değiştiriliyor.",
      },
    ],
    gallery: ["Salonlar", "Düğün sayfası"],
  },
  {
    slug: "crove",
    brand: "Crove",
    href: "https://crovemore.com/",
    domain: "crovemore.com",
    category: "Mekân",
    note: "Kafe",
    lead: "Kafe Crove'un sitesi. Ziyaretçi menüyü fiyatlarıyla görüyor, çalışma saatlerini ve konumu buluyor, Instagram'a tek dokunuşla geçiyor.",
    scope: ["Web tasarım", "Yazılım", "Menü sayfası"],
    highlights: [
      {
        title: "Hareketli açılış",
        desc: "Kruvasan, waffle ve kahveler açılışta serbest duruyor, fareyle birlikte farklı derinliklerde kayıyor.",
      },
      {
        title: "Fiyatlı menü",
        desc: "Tatlılar, sıcak ve soğuk içecekler ayrı bölümlerde. Üstteki düğmeler doğrudan ilgili bölüme götürüyor.",
      },
      {
        title: "Tek yerden fiyat",
        desc: "Ana sayfadaki ürün kartları fiyatı menüyle aynı listeden alıyor, ikisi hep birbirini tutuyor.",
      },
    ],
    gallery: ["Menü", "Instagram galerisi"],
  },
  {
    slug: "gozde-gokcek",
    brand: "Dr. Gözde Gökçek",
    href: "https://dermatolojiuzmani.com/",
    domain: "dermatolojiuzmani.com",
    category: "Sağlık",
    note: "Dermatoloji uzmanı",
    lead: "Dermatoloji uzmanı Dr. Gözde Gökçek'in sitesi. Kırktan fazla işlem altı grupta toplandı; ziyaretçi aradığını birkaç dokunuşta buluyor.",
    scope: ["Web tasarım", "Yazılım", "İçerik mimarisi", "WordPress'ten taşıma"],
    highlights: [
      {
        title: "Açılışta tedavi gezgini",
        desc: "Tedavi grupları açılış görselinin üzerinde yelpaze gibi açılıyor ve doğrudan ilgili sayfaya götürüyor.",
      },
      {
        title: "Her işlemin kendi sayfası",
        desc: "Sayfaların başında içindekiler listesi var. Hasta sorusunun yanıtına uzun metni taramadan ulaşıyor.",
      },
      {
        title: "Korunan adresler",
        desc: "Eski sitedeki her adres yeni karşılığına yönlendirildi, eski bağlantılar çalışmaya devam ediyor.",
      },
    ],
    gallery: ["Tedaviler", "İşlem sayfası"],
  },
  {
    slug: "es-cay",
    brand: "Es Çay",
    href: "https://escay.com.tr/",
    domain: "escay.com.tr",
    category: "E-ticaret",
    note: "Karadeniz çayı üreticisi",
    lead: "Karadeniz çayı üreticisi Es Çay için iki iş: çayın bahçeden bardağa yolunu anlatan bir tanıtım sitesi ve ayrı adreste çalışan bir çevrimiçi mağaza.",
    scope: ["Web tasarım", "Yazılım", "Çevrimiçi mağaza", "Blog"],
    highlights: [
      {
        title: "Harmanları yan yana görmek",
        desc: "Dört harman aynı sayfada karşılaştırılıyor, yanında demleme önerileri duruyor.",
      },
      {
        title: "Siteden mağazaya",
        desc: "Tanıtım sitesindeki ürünler ve yazılar ziyaretçiyi doğrudan mağazadaki karşılığına götürüyor.",
      },
      {
        title: "Üyeliksiz alışveriş",
        desc: "Mağazada üye olmadan sipariş verilebiliyor, sipariş takibi ve iade talebi siteden yapılıyor.",
      },
    ],
    gallery: ["Harmanlar", "Hakkımızda"],
  },
  {
    slug: "artalp",
    brand: "Artalp",
    href: "https://artalp.com.tr/",
    domain: "artalp.com.tr",
    category: "Üretim",
    note: "Hamam, sauna ve spa imalatı",
    lead: "Hamam, sauna, havuz ve spa imalatı yapan Artalp'in sitesi. Yapılan işler tam ekran görsellerle ve tanıtım filmiyle anlatılıyor.",
    scope: ["Web tasarım", "Yazılım", "Teklif akışı", "Blog"],
    highlights: [
      {
        title: "Mesajlaşarak teklif",
        desc: "Teklif sayfası bir sohbet ekranı gibi çalışıyor. Birkaç kısa soruyla projenin ne olduğu netleşiyor.",
      },
      {
        title: "Her imalata ayrı sayfa",
        desc: "Hamam, sauna, buhar odası, tuz odası, jakuzi ve havuz kendi sayfasında ayrıntısıyla anlatılıyor.",
      },
      {
        title: "Film ve katalog",
        desc: "Tanıtım filmi ana sayfada oynuyor, ürün kataloğu menüden tek dokunuşla açılıyor.",
      },
    ],
    gallery: ["Hamam imalatı", "Teklif sohbeti"],
  },
  {
    slug: "turkler-semsiye",
    brand: "Türkler Şemsiye",
    href: "https://turklersemsiye.com.tr/",
    domain: "turklersemsiye.com.tr",
    category: "Üretim",
    note: "Şemsiye ve şezlong üreticisi",
    lead: "1959'dan beri şemsiye üreten Türkler Şemsiye'nin ürün kataloğu. Otel, plaj ve kafe işletmeleri ürünü inceliyor, seçeneklerini belirleyip teklif istiyor.",
    scope: ["Web tasarım", "Yazılım", "Ürün kataloğu", "Teklif oluşturucu"],
    highlights: [
      {
        title: "Seçimden teklife",
        desc: "Ziyaretçi rengi ve seçenekleri işaretliyor, site bu seçimlerden hazır bir WhatsApp mesajı oluşturuyor.",
      },
      {
        title: "Serilere ayrılmış katalog",
        desc: "Plaj, teleskopik, yandan kollu ve mega şemsiyeler kendi sayfasında, ölçüleri ve renkleriyle duruyor.",
      },
      {
        title: "Markaya özel üretim",
        desc: "Logolu ve kurumsal renkli şemsiyeler için örnekli ayrı bir bölüm var.",
      },
    ],
    gallery: ["Mega şemsiyeler", "Markanıza özel"],
  },
  {
    slug: "yedi-mavi-cadde",
    brand: "Yedi Mavi Cadde",
    href: "https://www.yedimavicadde.com/",
    domain: "yedimavicadde.com",
    category: "Mekân",
    note: "Alışveriş ve yaşam merkezi",
    lead: "Zeytinburnu sahilindeki alışveriş ve yaşam merkezinin sitesi. Ziyaretçi markaları kategorilere göre geziyor, gideceği mağazayı haritada buluyor.",
    scope: ["Web tasarım", "Yazılım", "Etkileşimli harita", "Türkçe ve İngilizce"],
    highlights: [
      {
        title: "Yol tarifi veren harita",
        desc: "Mağazaya dokunan ziyaretçi yaya ya da araçla rotasını çiziyor, adım adım tarifi ekranda görüyor.",
      },
      {
        title: "Marka rehberi",
        desc: "Mağazalar restoran, moda, sağlık ve danışmanlık gibi kategorilere ayrılıyor.",
      },
      {
        title: "İki dil",
        desc: "Site ve harita Türkçe ve İngilizce kullanılıyor.",
      },
    ],
    gallery: ["Marka rehberi", "Etkileşimli harita"],
  },
  {
    slug: "celil-gokcek",
    brand: "Op. Dr. Ökkeş Celil Gökçek",
    href: "https://celilgokcek.com/",
    domain: "celilgokcek.com",
    category: "Sağlık",
    note: "Beyin ve sinir cerrahisi uzmanı",
    lead: "Beyin ve sinir cerrahisi uzmanı Op. Dr. Ökkeş Celil Gökçek'in sitesi. Sayfalar hastanın soracağı sorulara göre düzenlendi.",
    scope: ["Web tasarım", "Yazılım", "İçerik mimarisi", "WordPress'ten taşıma"],
    highlights: [
      {
        title: "Şikâyetten başlayan yol",
        desc: "Hasta bel ağrısı ya da uyuşma gibi şikâyetini seçiyor, oradan ilgili hastalığa ve tedaviye geçiyor.",
      },
      {
        title: "Omurgayı gösteren açılış",
        desc: "Açılıştaki model boyundan sağrıya kadar bölgeleri adlarıyla gösteriyor.",
      },
      {
        title: "Biz sizi arayalım",
        desc: "Kısa form birkaç ön soru soruyor ve yanıtları hazır bir WhatsApp mesajına çeviriyor.",
      },
    ],
    gallery: ["Hastalıklar", "Tedavi sayfası"],
  },
  {
    slug: "zeynep-ozel",
    brand: "Zeynep Özel Bridal",
    href: "https://zeynepozelbridal.com/",
    domain: "zeynepozelbridal.com",
    category: "Mekân",
    note: "Gelinlik ve özel tasarım",
    lead: "Şişli'deki gelinlik markası Zeynep Özel Bridal'ın sitesi. Gelinlik, nişanlık, kınalık ve abiyeler koleksiyon koleksiyon geziliyor.",
    scope: ["Web tasarım", "Koleksiyon kataloğu", "Blog"],
    highlights: [
      {
        title: "Fotoğraf önde",
        desc: "Açılış tam ekran koleksiyon çekimleriyle başlıyor, metin geri planda kalıyor.",
      },
      {
        title: "Kesime göre arama",
        desc: "Gelinlikler balık, A kesim, helen ve saten gibi kesim ve kumaşlara göre ayrılıyor.",
      },
      {
        title: "Yıllara göre koleksiyonlar",
        desc: "Her yılın koleksiyonu kendi sayfasında toplanıyor.",
      },
    ],
    gallery: ["Gelinlikler", "Kınalıklar"],
  },
  {
    slug: "eyup-baykara",
    brand: "Op. Dr. Eyüp Baykara",
    href: "https://endoskopikbelameliyati.com/",
    domain: "endoskopikbelameliyati.com",
    category: "Sağlık",
    note: "Endoskopik omurga cerrahisi",
    lead: "Beyin ve sinir cerrahisi uzmanı Op. Dr. Eyüp Baykara'nın sitesi. Açılışta, ziyaretçi kaydırdıkça dönen üç boyutlu bir omurga var.",
    scope: ["Web tasarım", "Yazılım", "3D model", "İçerik yönetimi"],
    highlights: [
      {
        title: "Üç boyutlu omurga",
        desc: "Model tarayıcıda canlı çiziliyor. Yüklenene kadar yerinde bir görsel duruyor, sayfa beklemeden açılıyor.",
      },
      {
        title: "Ön soru formu",
        desc: "Form, WhatsApp'a geçmeden önce birkaç soru soruyor. Ekip konuşmaya bu bilgilerle başlıyor.",
      },
      {
        title: "Tedavi ve deneyim sayfaları",
        desc: "Bel fıtığı, boyun fıtığı ve kanal darlığı ayrı ayrı anlatılıyor; hasta videoları ve blog bunları tamamlıyor.",
      },
    ],
    gallery: ["Tedavi sayfası", "Blog"],
  },
  {
    slug: "armonia-davet",
    brand: "Armonia Davet",
    href: "https://armoniadavet.com/",
    domain: "armoniadavet.com",
    category: "Mekân",
    note: "Düğün ve davet salonları",
    lead: "İstanbul'da birçok salonu olan Armonia Davet'in sitesi. Ziyaretçi salonları yan yana görüyor, beğendiği için teklif istiyor.",
    scope: ["Web tasarım", "Salon sayfaları", "Teklif formu", "Blog"],
    highlights: [
      {
        title: "Her salonun kendi sayfası",
        desc: "Salonlar fotoğrafları, kapasiteleri ve konumlarıyla ayrı ayrı anlatılıyor.",
      },
      {
        title: "Semte göre menü",
        desc: "Bayrampaşa, Çamlıca, Sarıyer ve Güngören salonları menüde ayrı gruplarda duruyor.",
      },
      {
        title: "Adım adım teklif",
        desc: "Form salonu, organizasyon türünü, menüyü, tarihi ve davetli sayısını sırayla soruyor.",
      },
    ],
    gallery: ["Salonlar", "Salon sayfası"],
  },
  {
    slug: "bahex-mobilya",
    brand: "Bahex Mobilya",
    href: "https://bahexmobilya.com/",
    domain: "bahexmobilya.com",
    category: "E-ticaret",
    note: "Bahçe mobilyası mağazası",
    lead: "Bahçe ve dış mekân mobilyası üreten Bahex'in çevrimiçi mağazası. Evi için bakan da kafe ya da düğün alanı kuran da kendi bölümünü buluyor.",
    scope: ["Mağaza tasarımı", "E-ticaret kurulumu", "Ürün kataloğu"],
    highlights: [
      {
        title: "Kullanım yerine göre menü",
        desc: "Bahçe, balkon, kafe ve düğün organizasyonu ürünleri ayrı kategorilerde.",
      },
      {
        title: "Süzerek seçim",
        desc: "Bahçe takımları renge ve kişi sayısına göre süzülüyor.",
      },
      {
        title: "Üç ayrı seri",
        desc: "Premium, Project ve Basic serileri ana sayfada kendi sekmesinde gösteriliyor.",
      },
    ],
    gallery: ["Bahçe takımları", "Şezlonglar"],
  },
  {
    slug: "rasid-aykota",
    brand: "Doç. Dr. M. Raşid Aykota",
    href: "https://tupmiderevizyon.com/",
    domain: "tupmiderevizyon.com",
    category: "Sağlık",
    note: "Genel cerrahi uzmanı",
    lead: "Denizli'de çalışan genel cerrahi uzmanı Doç. Dr. M. Raşid Aykota'nın sitesi. İlk mesajdan yıllık kontrollere kadar hastanın yolunu baştan anlatıyor.",
    scope: ["Web tasarım", "Yazılım", "Soru formu", "Reklam ölçümü"],
    highlights: [
      {
        title: "Süreç sayfası",
        desc: "Ameliyattan önce, ameliyat ve sonrası adım adım yazıyor. Hasta sırada ne olduğunu biliyor.",
      },
      {
        title: "Konuya göre hazır mesaj",
        desc: "WhatsApp düğmeleri, ziyaretçinin baktığı konuya göre hazırlanmış bir mesajla açılıyor.",
      },
      {
        title: "Vücut kitle indeksi hesabı",
        desc: "Hesaplayıcı menüde duruyor, her sayfadan tek dokunuşla açılıyor.",
      },
    ],
    gallery: ["Tedaviler", "Süreç sayfası"],
  },
  {
    slug: "bi-anne-atolyesi",
    brand: "Bi Anne Atölyesi",
    href: "https://bianneatolyesi.com/",
    domain: "bianneatolyesi.com",
    category: "E-ticaret",
    note: "Yenidoğan giyim ve dekor",
    lead: "Yenidoğan giyim ve bebek odası ürünleri yapan atölyenin çevrimiçi mağazası. İsme özel hazırlanan ürünler öne çıkıyor.",
    scope: ["Mağaza tasarımı", "E-ticaret kurulumu", "Ürün kataloğu"],
    highlights: [
      {
        title: "Hediyeye göre kategoriler",
        desc: "Anı küpleri, nakışlı takımlar, duvar panoları ve mevlüt hediyelikleri ayrı ayrı geziliyor.",
      },
      {
        title: "Aramayla başlayan mağaza",
        desc: "Ürün arama kutusu her sayfanın üstünde duruyor.",
      },
      {
        title: "Atölyeye yakışan görünüm",
        desc: "Toprak tonları ve yumuşak köşeli kartlar ürün fotoğraflarını öne çıkarıyor.",
      },
    ],
    gallery: ["Bebek odası", "Nakışlı yenidoğan"],
  },
  {
    slug: "sekiz-ocakbasi",
    brand: "Sekiz Ocakbaşı",
    href: "https://sekizocakbasi.com/",
    domain: "sekizocakbasi.com",
    category: "Mekân",
    note: "Restoran",
    lead: "Sekiz Ocakbaşı'nın sitesi. Ziyaretçi ateşin havasını görüyor, menüye bakıyor ve rezervasyonunu yapıyor.",
    scope: ["Web tasarım", "Menü sayfası", "Blog"],
    highlights: [
      {
        title: "Rezervasyon hep elinin altında",
        desc: "Rezervasyon düğmesi menü çubuğunda duruyor, her sayfadan ulaşılıyor.",
      },
      {
        title: "Anlatan menü",
        desc: "Mezeler ve etler kısa açıklamalarıyla yazıyor, misafir ne yiyeceğini bilerek geliyor.",
      },
      {
        title: "Mekânın havası",
        desc: "Koyu zemin, köz kırmızısı ve ateş görselleri sitenin her sayfasında sürüyor.",
      },
    ],
    gallery: ["Menü", "Hakkımızda"],
  },
  {
    slug: "infofluencer",
    brand: "Infofluencer",
    href: "https://infofluencer.co/tr",
    domain: "infofluencer.co",
    category: "Yazılım",
    note: "Influencer pazarlama platformu",
    lead: "Influencer pazarlama platformu Infofluencer'ın tanıtım sitesi. Aynı ürünü markalara ve içerik üreticilerine ayrı ayrı, iki dilde anlatıyor.",
    scope: ["Web tasarım", "Yazılım", "Blog", "Türkçe ve İngilizce"],
    highlights: [
      {
        title: "İki kitle, iki anlatım",
        desc: "Markalar ve içerik üreticileri kendi özellik sayfalarını ve paketlerini görüyor.",
      },
      {
        title: "Özellikler ekran üzerinde",
        desc: "Keşif, eşleştirme, kampanya ve raporlama gibi araçların her biri kendi sayfasında gösteriliyor.",
      },
      {
        title: "Rehber yazıları",
        desc: "Influencer pazarlamasına yeni başlayanlar için hazırlanan yazılar blogda toplanıyor.",
      },
    ],
    gallery: ["Eşleştirme özelliği", "Rehber yazıları"],
  },
];

/** Shown on the home and web design pages. */
export const featuredSites = builtSites.slice(0, 9);

export function getSiteBySlug(slug: string) {
  return builtSites.find((site) => site.slug === slug);
}
