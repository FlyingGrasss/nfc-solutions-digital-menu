import type { Category, Product, RestaurantSettings, StaffMember } from "./types";

const asset = (name: string) => `/assets/${name}`;

export const restaurant = {
  name: "Bi Urla",
  logo: asset("logo-bi-urla-DBK8QfSV.png"),
  logoAlt: "Bi Urla logosu",
  heroVideo: asset("hero-video.mp4"),
  contact: {
    phone: "+90 000 000 00 00"
  },
  landing: {
    heading: "Menümüzü İnceleyin, Siparişinizi Verin"
  },
  pageTitles: {
    customer: "Menü — Bi Urla",
    admin: "Admin — Bi Urla"
  },
  metaDescription: "Bi Urla — QR ile masa başından kolay sipariş.",
  tables: Array.from({ length: 20 }, (_, index) => String(index + 1))
};

export const defaultSettings: RestaurantSettings = {
  id: "00000000-0000-0000-0000-000000000001",
  total_tables: 20
};

export const defaultStaff: StaffMember[] = [
  { id: "00000000-0000-0000-0000-000000000101", name: "Admin", password: "1234", role: "admin" },
  { id: "00000000-0000-0000-0000-000000000102", name: "Kasiyer", password: "1234", role: "kasiyer" },
  { id: "00000000-0000-0000-0000-000000000103", name: "Garson", password: "1234", role: "garson" },
  { id: "00000000-0000-0000-0000-000000000104", name: "Mutfak", password: "1234", role: "mutfak" },
  { id: "00000000-0000-0000-0000-000000000105", name: "Bar", password: "1234", role: "bar" }
];

export const categories: Category[] = [
  { id: "Ana Yemekler", label: "Ana Yemekler", image: asset("cat-kahvalti-DjmcoOvS.jpg") },
  { id: "İçecekler", label: "İçecekler", image: asset("cat-icecekler-D4l-KuuT.jpg"), dark: true },
  { id: "Ortaya Sıcak-Soğuk", label: "Ortaya Sıcak-Soğuk", image: asset("cat-pisi-Bg3HmnvL.jpg") },
  { id: "Salatalar", label: "Salatalar", image: asset("cat-anatatlar-CNple0xz.jpg") },
  { id: "Tatlı", label: "Tatlı", image: asset("cat-gozleme-BXwO6WUy.jpg") },
  { id: "Mezeler", label: "Mezeler", image: asset("cat-ciborek-BmnsZEhV.jpg") }
];

export const products: Product[] = [
  {
    id: "izgara-dana-bonfile",
    name: "Izgara Dana Bonfile",
    category: "Ana Yemekler",
    description: "Tereyağlı patates püresi ve sıcak sebzeler ile servis edilir.",
    price: 1400,
    image: asset("item-dana-bonfile-jLn1MThE.jpg"),
    station: "kitchen"
  },
  {
    id: "izgara-kofte",
    name: "Izgara Köfte",
    category: "Ana Yemekler",
    description: "Hardallı baby patates ve domates ile servis edilir.",
    price: 840,
    image: asset("item-kofte-DoMg9RGC.jpg"),
    station: "kitchen"
  },
  {
    id: "sicak-mantar-sote",
    name: "Sıcak Mantar Sote",
    category: "Ortaya Sıcak-Soğuk",
    description: "Tereyağında sotelenmiş kültür mantarı, taze kekik ile.",
    price: 320,
    image: asset("item-mantar-sote-CDzUC6CM.jpg"),
    station: "kitchen"
  },
  {
    id: "soguk-antipasti-tabagi",
    name: "Soğuk Antipasti Tabağı",
    category: "Ortaya Sıcak-Soğuk",
    description: "Mevsim yeşillikleri, közlenmiş biber ve zeytinyağlı çeşitler.",
    price: 380,
    image: asset("item-antipasti-DLo3SrA7.jpg"),
    station: "kitchen"
  },
  {
    id: "akdeniz-salatasi",
    name: "Akdeniz Salatası",
    category: "Salatalar",
    description: "Roka, cherry domates, beyaz peynir ve nar ekşili sos.",
    price: 260,
    image: asset("item-akdeniz-salata-DHdYfOVv.jpg"),
    station: "kitchen"
  },
  {
    id: "sezar-salata",
    name: "Sezar Salata",
    category: "Salatalar",
    description: "Marul, ızgara tavuk, parmesan ve klasik sezar sos.",
    price: 290,
    image: asset("item-sezar-BdhFc3Z4.jpg"),
    station: "kitchen"
  },
  {
    id: "sutlac",
    name: "Sütlaç",
    category: "Tatlı",
    description: "Fırında pişirilmiş geleneksel sütlaç.",
    price: 160,
    image: asset("item-sutlac-bkp4RXW5.jpg"),
    station: "kitchen"
  },
  {
    id: "cikolatali-sufle",
    name: "Çikolatalı Sufle",
    category: "Tatlı",
    description: "Akışkan bitter çikolata dolgulu, vanilyalı dondurma ile.",
    price: 220,
    image: asset("item-sufle-QVDYS1Ns.jpg"),
    station: "kitchen"
  },
  {
    id: "haydari",
    name: "Haydari",
    category: "Mezeler",
    description: "Süzme yoğurt, taze nane ve sarımsak.",
    price: 140,
    image: asset("item-haydari-CiRPfQn3.jpg"),
    station: "kitchen"
  },
  {
    id: "koz-patlican",
    name: "Köz Patlıcan",
    category: "Mezeler",
    description: "Közlenmiş patlıcan, zeytinyağı ve limon.",
    price: 160,
    image: asset("item-koz-patlican-CE4j7XXo.jpg"),
    station: "kitchen"
  },
  {
    id: "coca-cola",
    name: "Coca Cola",
    category: "İçecekler",
    subcategory: "Soft İçecekler",
    description: "Soğuk servis edilir.",
    price: 90,
    image: asset("item-cola-5u3EehVv.jpg"),
    station: "bar"
  },
  {
    id: "coca-cola-zero",
    name: "Coca Cola Zero",
    category: "İçecekler",
    subcategory: "Soft İçecekler",
    description: "Soğuk servis edilir.",
    price: 90,
    image: asset("item-cola-zero-fduRobkT.jpg"),
    station: "bar"
  },
  {
    id: "yeni-raki-35cl",
    name: "Yeni Rakı 35cl",
    category: "İçecekler",
    subcategory: "Şişe Rakı",
    description: "Şişe servis.",
    price: 1200,
    image: asset("item-raki-kadeh-6237h8aj.jpg"),
    station: "bar"
  },
  {
    id: "tekirdag-raki-70cl",
    name: "Tekirdağ Rakı 70cl",
    category: "İçecekler",
    subcategory: "Şişe Rakı",
    description: "Şişe servis.",
    price: 2400,
    image: asset("item-tekirdag-raki-70-CH64rZd9.jpg"),
    station: "bar"
  },
  {
    id: "yeni-raki-kadeh",
    name: "Yeni Rakı Kadeh",
    category: "İçecekler",
    subcategory: "Kadeh Servis",
    description: "Kadeh servis.",
    price: 180,
    image: asset("item-raki-kadeh-6237h8aj.jpg"),
    station: "bar"
  },
  {
    id: "tekirdag-raki-kadeh",
    name: "Tekirdağ Rakı Kadeh",
    category: "İçecekler",
    subcategory: "Kadeh Servis",
    description: "Kadeh servis.",
    price: 220,
    image: asset("item-raki-kadeh-6237h8aj.jpg"),
    station: "bar"
  },
  {
    id: "efes-pilsen",
    name: "Efes Pilsen",
    category: "İçecekler",
    subcategory: "Biralar",
    description: "Soğuk servis edilir.",
    price: 180,
    image: asset("item-efes-BDH2ech-.jpg"),
    station: "bar"
  },
  {
    id: "bomonti-filtresiz",
    name: "Bomonti Filtresiz",
    category: "İçecekler",
    subcategory: "Biralar",
    description: "Soğuk servis edilir.",
    price: 220,
    image: asset("item-bomonti-CqS7qNZy.jpg"),
    station: "bar"
  },
  {
    id: "smirnoff-vodka",
    name: "Smirnoff Vodka",
    category: "İçecekler",
    subcategory: "Vodka, Rom & Tekila",
    description: "Kadeh servis.",
    price: 260,
    image: asset("item-gin-blue-BsNDEG0Q.jpg"),
    station: "bar"
  },
  {
    id: "bacardi-rom",
    name: "Bacardi Rom",
    category: "İçecekler",
    subcategory: "Vodka, Rom & Tekila",
    description: "Kadeh servis.",
    price: 280,
    image: asset("item-rum-BwAkBFD8.jpg"),
    station: "bar"
  },
  {
    id: "beefeater-gin",
    name: "Beefeater Gin",
    category: "İçecekler",
    subcategory: "Cinler",
    description: "Kadeh servis.",
    price: 280,
    image: asset("item-gin-k5z5Az67.jpg"),
    station: "bar"
  },
  {
    id: "bombay-sapphire",
    name: "Bombay Sapphire",
    category: "İçecekler",
    subcategory: "Cinler",
    description: "Kadeh servis.",
    price: 320,
    image: asset("item-gin-blue-BsNDEG0Q.jpg"),
    station: "bar"
  },
  {
    id: "aperol",
    name: "Aperol",
    category: "İçecekler",
    subcategory: "Likörler & Aperitifler",
    description: "Kadeh servis.",
    price: 240,
    image: asset("item-aperol-CWlii_VD.jpg"),
    station: "bar"
  },
  {
    id: "campari",
    name: "Campari",
    category: "İçecekler",
    subcategory: "Likörler & Aperitifler",
    description: "Kadeh servis.",
    price: 260,
    image: asset("item-campari-BQn-HLVs.jpg"),
    station: "bar"
  },
  {
    id: "urla-sunset",
    name: "Urla Sunset",
    category: "İçecekler",
    subcategory: "İmza Kokteyller",
    description: "İmza kokteyl.",
    price: 380,
    image: asset("item-urla-sunset-Bi9O6K_V.jpg"),
    station: "bar"
  },
  {
    id: "bi-urla-spritz",
    name: "Bi Urla Spritz",
    category: "İçecekler",
    subcategory: "İmza Kokteyller",
    description: "İmza kokteyl.",
    price: 360,
    image: asset("item-spritz-IErTF-oo.jpg"),
    station: "bar"
  },
  {
    id: "mojito",
    name: "Mojito",
    category: "İçecekler",
    subcategory: "Klasik Kokteyller",
    description: "Klasik kokteyl.",
    price: 320,
    image: asset("item-mojito-ZUJAQSpM.jpg"),
    station: "bar"
  },
  {
    id: "negroni",
    name: "Negroni",
    category: "İçecekler",
    subcategory: "Klasik Kokteyller",
    description: "Klasik kokteyl.",
    price: 340,
    image: asset("item-negroni-DY1q2fIV.jpg"),
    station: "bar"
  },
  {
    id: "jack-daniels",
    name: "Jack Daniel's",
    category: "İçecekler",
    subcategory: "Viskiler",
    description: "Kadeh servis.",
    price: 320,
    image: asset("item-jack-CWxUgrb_.jpg"),
    station: "bar"
  },
  {
    id: "chivas-regal-12",
    name: "Chivas Regal 12",
    category: "İçecekler",
    subcategory: "Viskiler",
    description: "Kadeh servis.",
    price: 380,
    image: asset("item-chivas-DcU-Lw9c.jpg"),
    station: "bar"
  },
  {
    id: "kup-beyaz-kadeh",
    name: "Küp Beyaz - Kadeh",
    category: "İçecekler",
    subcategory: "Küp Şarapçılık",
    description: "Kadeh şarap.",
    price: 240,
    image: asset("item-beyaz-sarap-DekPuD8n.jpg"),
    station: "bar"
  },
  {
    id: "kup-kirmizi-sise",
    name: "Küp Kırmızı - Şişe",
    category: "İçecekler",
    subcategory: "Küp Şarapçılık",
    description: "Şişe şarap.",
    price: 1400,
    image: asset("item-kirmizi-sarap-DBWOWOua.jpg"),
    station: "bar"
  },
  {
    id: "pamukkale-nodus-kadeh",
    name: "Pamukkale Nodus - Kadeh",
    category: "İçecekler",
    subcategory: "Pamukkale Şarapçılık",
    description: "Kadeh şarap.",
    price: 220,
    image: asset("item-beyaz-sarap-DekPuD8n.jpg"),
    station: "bar"
  },
  {
    id: "pamukkale-anfora-sise",
    name: "Pamukkale Anfora - Şişe",
    category: "İçecekler",
    subcategory: "Pamukkale Şarapçılık",
    description: "Şişe şarap.",
    price: 1100,
    image: asset("item-beyaz-sarap-DekPuD8n.jpg"),
    station: "bar"
  },
  {
    id: "suvla-sur-kadeh",
    name: "Suvla Sur - Kadeh",
    category: "İçecekler",
    subcategory: "Suvla Şarapları",
    description: "Kadeh şarap.",
    price: 260,
    image: asset("item-kirmizi-sarap-DBWOWOua.jpg"),
    station: "bar"
  },
  {
    id: "suvla-reserve-sise",
    name: "Suvla Reserve - Şişe",
    category: "İçecekler",
    subcategory: "Suvla Şarapları",
    description: "Şişe şarap.",
    price: 1800,
    image: asset("item-kirmizi-sarap-DBWOWOua.jpg"),
    station: "bar"
  },
  {
    id: "vinkara-kalecik-karasi-kadeh",
    name: "Vinkara Kalecik Karası - Kadeh",
    category: "İçecekler",
    subcategory: "Vinkara Şarapçılık",
    description: "Kadeh şarap.",
    price: 240,
    image: asset("item-kirmizi-sarap-DBWOWOua.jpg"),
    station: "bar"
  },
  {
    id: "vinkara-reserve-sise",
    name: "Vinkara Reserve - Şişe",
    category: "İçecekler",
    subcategory: "Vinkara Şarapçılık",
    description: "Şişe şarap.",
    price: 1600,
    image: asset("item-kirmizi-sarap-DBWOWOua.jpg"),
    station: "bar"
  },
  {
    id: "urla-nexus-kadeh",
    name: "Urla Nexus - Kadeh",
    category: "İçecekler",
    subcategory: "Urla Şarapçılık",
    description: "Kadeh şarap.",
    price: 280,
    image: asset("item-kirmizi-sarap-DBWOWOua.jpg"),
    station: "bar"
  },
  {
    id: "urla-tempus-sise",
    name: "Urla Tempus - Şişe",
    category: "İçecekler",
    subcategory: "Urla Şarapçılık",
    description: "Şişe şarap.",
    price: 2200,
    image: asset("item-kirmizi-sarap-DBWOWOua.jpg"),
    station: "bar"
  },
  {
    id: "usca-beyaz-kadeh",
    name: "Usca Beyaz - Kadeh",
    category: "İçecekler",
    subcategory: "Usca Şarapçılık",
    description: "Kadeh şarap.",
    price: 250,
    image: asset("item-beyaz-sarap-DekPuD8n.jpg"),
    station: "bar"
  },
  {
    id: "usca-kirmizi-sise",
    name: "Usca Kırmızı - Şişe",
    category: "İçecekler",
    subcategory: "Usca Şarapçılık",
    description: "Şişe şarap.",
    price: 1700,
    image: asset("item-kirmizi-sarap-DBWOWOua.jpg"),
    station: "bar"
  }
];
