import type { Category, Product, RestaurantSettings, StaffMember } from "./types";

const asset = (name: string) => `/assets/${name}`;

export const restaurant = {
  name: "Bi Urla",
  logo: asset("logo-bi-urla-DBK8QfSV.png"),
  pageTitles: {
    customer: "Bi Urla Menü",
    admin: "Bi Urla Yönetim"
  },
  metaDescription: "Bi Urla dijital menü ve sipariş ekranı.",
  tables: Array.from({ length: 16 }, (_, index) => String(index + 1))
};

export const defaultSettings: RestaurantSettings = {
  id: "00000000-0000-0000-0000-000000000001",
  total_tables: 16
};

export const defaultStaff: StaffMember[] = [
  { id: "00000000-0000-0000-0000-000000000101", name: "Admin", password: "1234", role: "admin" },
  { id: "00000000-0000-0000-0000-000000000102", name: "Kasiyer", password: "1234", role: "kasiyer" },
  { id: "00000000-0000-0000-0000-000000000103", name: "Garson", password: "1234", role: "garson" },
  { id: "00000000-0000-0000-0000-000000000104", name: "Mutfak", password: "1234", role: "mutfak" },
  { id: "00000000-0000-0000-0000-000000000105", name: "Bar", password: "1234", role: "bar" }
];

export const categories: Category[] = [
  { id: "kahvalti", label: "Kahvaltı", image: asset("cat-kahvalti-DjmcoOvS.jpg") },
  { id: "pisi", label: "Pişi", image: asset("cat-pisi-Bg3HmnvL.jpg") },
  { id: "gozleme", label: "Gözleme", image: asset("cat-gozleme-BXwO6WUy.jpg") },
  { id: "ciborek", label: "Çibörek", image: asset("cat-ciborek-BmnsZEhV.jpg") },
  { id: "ana-tatlar", label: "Ana Tatlar", image: asset("cat-anatatlar-CNple0xz.jpg") },
  { id: "icecekler", label: "İçecekler", image: asset("cat-icecekler-D4l-KuuT.jpg"), dark: true }
];

export const products: Product[] = [
  {
    id: "haydari",
    name: "Haydari",
    category: "kahvalti",
    description: "Süzme yoğurt, taze otlar, zeytinyağı ve hafif sarımsak.",
    price: 145,
    image: asset("item-haydari-CiRPfQn3.jpg"),
    station: "kitchen"
  },
  {
    id: "koz-patlican",
    name: "Köz Patlıcan",
    category: "kahvalti",
    description: "Odun ateşinde közlenmiş patlıcan, zeytinyağı ve nar ekşisi.",
    price: 165,
    image: asset("item-koz-patlican-CE4j7XXo.jpg"),
    station: "kitchen"
  },
  {
    id: "antipasti",
    name: "Antipasti Tabağı",
    category: "pisi",
    description: "Mevsimlik sebzeler, peynirler ve ev yapımı mezeler.",
    price: 260,
    image: asset("item-antipasti-DLo3SrA7.jpg"),
    station: "kitchen"
  },
  {
    id: "mantar-sote",
    name: "Mantar Sote",
    category: "gozleme",
    description: "Tereyağında sote mantar, taze kekik ve sarımsak.",
    price: 210,
    image: asset("item-mantar-sote-CDzUC6CM.jpg"),
    station: "kitchen"
  },
  {
    id: "kofte",
    name: "Izgara Köfte",
    category: "ciborek",
    description: "Dana köfte, köz biber, patates ve ev sosu.",
    price: 390,
    image: asset("item-kofte-DoMg9RGC.jpg"),
    station: "kitchen"
  },
  {
    id: "dana-bonfile",
    name: "Dana Bonfile",
    category: "ana-tatlar",
    description: "Döküm tavada mühürlenmiş bonfile, demi-glace ve sebze.",
    price: 690,
    image: asset("item-dana-bonfile-jLn1MThE.jpg"),
    station: "kitchen",
    options: [
      { key: "pisim", label: "Pişim", mode: "single", values: ["Az", "Orta", "İyi"] }
    ]
  },
  {
    id: "akdeniz-salata",
    name: "Akdeniz Salata",
    category: "ana-tatlar",
    description: "Yeşillikler, domates, salatalık, zeytin, beyaz peynir.",
    price: 255,
    image: asset("item-akdeniz-salata-DHdYfOVv.jpg"),
    station: "kitchen"
  },
  {
    id: "sezar-salata",
    name: "Sezar Salata",
    category: "ana-tatlar",
    description: "Marul, tavuk, kruton, parmesan ve Sezar sos.",
    price: 285,
    image: asset("item-sezar-BdhFc3Z4.jpg"),
    station: "kitchen"
  },
  {
    id: "sufle",
    name: "Sufle",
    category: "ana-tatlar",
    description: "Sıcak çikolatalı sufle, pudra şekeri ile.",
    price: 190,
    image: asset("item-sufle-QVDYS1Ns.jpg"),
    station: "kitchen"
  },
  {
    id: "sutlac",
    name: "Fırın Sütlaç",
    category: "ana-tatlar",
    description: "Geleneksel fırın sütlaç, tarçın ve fındık.",
    price: 175,
    image: asset("item-sutlac-bkp4RXW5.jpg"),
    station: "kitchen"
  },
  {
    id: "turk-kahvesi",
    name: "Türk Kahvesi",
    category: "icecekler",
    subcategory: "Sıcak İçecekler",
    description: "Klasik bakır cezvede pişirilmiş kahve.",
    price: 85,
    image: asset("cat-icecekler-D4l-KuuT.jpg"),
    station: "bar",
    options: [{ key: "seker", label: "Şeker", mode: "single", values: ["Sade", "Az Şekerli", "Orta", "Şekerli"] }]
  },
  {
    id: "limonata",
    name: "Ev Yapımı Limonata",
    category: "icecekler",
    subcategory: "Soğuk İçecekler",
    description: "Taze limon ve nane ile günlük hazırlanır.",
    price: 110,
    image: asset("cat-icecekler-D4l-KuuT.jpg"),
    station: "bar"
  }
];
