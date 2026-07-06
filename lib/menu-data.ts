import type {
  Category,
  Product,
  RestaurantSettings,
  StaffMember,
} from "./types";

const asset = (name: string) => `/assets/${name}`;

export const restaurant = {
  name: "Ristorante Pizzeria Venedik",
  logo: asset("logo-pizzavenedik.jpg"),
  logoAlt: "Ristorante Pizzeria Venedik logosu",
  heroVideo: asset("hero-video.mp4"),
  contact: {
    phone: "+90 232 422 27 35",
  },
  landing: {
    heading: "1979'dan beri en sevdiğiniz İtalyan",
  },
  pageTitles: {
    customer: "Menü — Pizza Venedik",
    admin: "Admin — Pizza Venedik",
  },
  metaDescription:
    "Ristorante Pizzeria Venedik — QR ile masa başından kolay sipariş.",
  tables: Array.from({ length: 20 }, (_, index) => String(index + 1)),
};

export const defaultSettings: RestaurantSettings = {
  id: "00000000-0000-0000-0000-000000000001",
  total_tables: 20,
};

export const defaultStaff: StaffMember[] = [
  {
    id: "00000000-0000-0000-0000-000000000101",
    name: "Admin",
    password: "1234",
    role: "admin",
  },
  {
    id: "00000000-0000-0000-0000-000000000102",
    name: "Kasiyer",
    password: "1234",
    role: "kasiyer",
  },
  {
    id: "00000000-0000-0000-0000-000000000103",
    name: "Garson",
    password: "1234",
    role: "garson",
  },
  {
    id: "00000000-0000-0000-0000-000000000104",
    name: "Mutfak",
    password: "1234",
    role: "mutfak",
  },
  {
    id: "00000000-0000-0000-0000-000000000105",
    name: "Bar",
    password: "1234",
    role: "bar",
  },
];

export const categories: Category[] = [
  {
    id: "Antipasti",
    label: "Antipasti / Başlangıçlar",
    image: asset("burrata-pomodoro.jpg"),
  },
  {
    id: "Salatalar",
    label: "Salatalar",
    image: asset("item-akdeniz-salata-DHdYfOVv.jpg"),
  },
  {
    id: "Taze Makarnalar",
    label: "Taze Makarnalar / Pasta Fresca",
    image: asset("tagliatelle-ragu.jpg"),
  },
  { id: "Pizzalar", label: "Pizzalar", image: asset("pizza-venedik.jpg") },
  {
    id: "Ana Yemekler",
    label: "Ana Yemekler / Secondi Piatti",
    image: asset("item-dana-bonfile-jLn1MThE.jpg"),
  },
  {
    id: "Tatlılar",
    label: "Tatlılar / Dolci",
    image: asset("item-spritz-IErTF-oo.jpg"),
  },
  {
    id: "İçecekler",
    label: "İçecekler / Bevande",
    image: asset("item-cola-5u3EehVv.jpg"),
    dark: true,
  },
];

export const products: Product[] = [
  // ANTIPASTI
  {
    id: "burrata-con-pomodoro",
    name: "Burrata con Pomodoro",
    category: "Antipasti",
    description:
      "Burrata peyniri, közlenmiş biber, roka, domates, yıllanmış balsamik.",
    price: 1200,
    image: asset("burrata-pomodoro.jpg"),
    station: "kitchen",
  },
  {
    id: "carpaccio-di-manzo",
    name: "Carpaccio di Manzo",
    category: "Antipasti",
    description: "Dana carpaccio, roka, parmesan.",
    price: 1100,
    image: asset("item-antipasti-DLo3SrA7.jpg"),
    station: "kitchen",
  },
  {
    id: "burrata-tartufo",
    name: "Burrata Tartufo",
    category: "Antipasti",
    description: "Trüflü burrata, pişirilmiş istiridye mantarı.",
    price: 1300,
    image: asset("item-arancini.jpg"),
    station: "kitchen",
  },
  {
    id: "parmigiana-di-melanzane",
    name: "Parmigiana di Melanzane",
    category: "Antipasti",
    description:
      "Fırınlanmış patlıcan, fesleğenli domates sosu, parmesan, mozzarella.",
    price: 930,
    image: asset("item-koz-patlican-CE4j7XXo.jpg"),
    station: "kitchen",
  },
  {
    id: "arancini-di-riso",
    name: "Arancini di Riso",
    category: "Antipasti",
    description: "Porçini mantarlı risotto topu, parmesan sos.",
    price: 850,
    image: asset("item-mantar-sote-CDzUC6CM.jpg"),
    station: "kitchen",
  },

  // SALATALAR
  {
    id: "insalata-mista",
    name: "Insalata Mista",
    category: "Salatalar",
    description:
      "Roka, marul, çeri domates, salatalık, beyaz peynir, mısır, fesleğen sos.",
    price: 850,
    image: asset("item-akdeniz-salata-DHdYfOVv.jpg"),
    station: "kitchen",
  },
  {
    id: "insalata-di-cesare-con-pollo",
    name: "Insalata di Cesare con Pollo",
    category: "Salatalar",
    description: "Izgara tavuk, marul, parmesan peyniri, kruton, sezar sos.",
    price: 950,
    image: asset("item-sezar-BdhFc3Z4.jpg"),
    station: "kitchen",
  },

  // TAZE MAKARNALAR
  {
    id: "tagliatelle-al-ragu",
    name: "Tagliatelle al Ragu",
    category: "Taze Makarnalar",
    description: "Kıyma sos, parmesan peyniri.",
    price: 980,
    image: asset("tagliatelle-ragu.jpg"),
    station: "kitchen",
  },
  {
    id: "tagliatelle-al-pesto",
    name: "Tagliatelle al Pesto",
    category: "Taze Makarnalar",
    description: "Taze fesleğenli pesto sos, domates.",
    price: 930,
    image: asset("item-salmone.jpg"),
    station: "kitchen",
  },
  {
    id: "conchiglie-arrabbiata",
    name: "Conchiglie Arrabbiata",
    category: "Taze Makarnalar",
    description: "Acılı domates sos.",
    price: 850,
    image: asset("item-conchiglie-arrabbiata.jpg"),
    station: "kitchen",
  },
  {
    id: "lasagne-alla-bolognese",
    name: "Lasagne alla Bolognese",
    category: "Taze Makarnalar",
    description: "Dana kıyma soslu lazanya.",
    price: 1100,
    image: asset("item-lasagne.jpg"),
    station: "kitchen",
  },

  // PIZZALAR
  {
    id: "pizza-margherita",
    name: "Pizza Margherita",
    category: "Pizzalar",
    description: "Domates sos, mozzarella peyniri.",
    price: 700,
    image: asset("pizza-margherita.jpg"),
    station: "kitchen",
  },
  {
    id: "pizza-ai-funghi",
    name: "Pizza ai Funghi",
    category: "Pizzalar",
    description: "Domates sos, mozzarella peyniri, mantar.",
    price: 820,
    image: asset("item-pizza-speciale.jpg"),
    station: "kitchen",
  },
  {
    id: "pizza-al-pesto-di-pistacchi",
    name: "Pizza al Pesto di Pistacchi",
    category: "Pizzalar",
    description:
      "Şam fıstıklı pesto sos, mozzarella peyniri, kabak, füme et, parmesan peyniri, roka, trüf mantarı yağı.",
    price: 1100,
    image: asset("item-pizza-pistacchi.jpg"),
    station: "kitchen",
  },
  {
    id: "pizza-quattro-stagioni",
    name: "Pizza Quattro Stagioni",
    category: "Pizzalar",
    description:
      "Domates sos, mozzarella peyniri, jambon, mantar, turşu biber, zeytin.",
    price: 950,
    image: asset("item-strudel.jpg"),
    station: "kitchen",
  },
  {
    id: "pizza-venedik",
    name: "Pizza Venedik",
    category: "Pizzalar",
    description: "Domates sos, mozzarella peyniri, jambon, mantar, salam.",
    price: 980,
    image: asset("pizza-venedik.jpg"),
    station: "kitchen",
  },
  {
    id: "pizza-speciale",
    name: "Pizza Speciale",
    category: "Pizzalar",
    description:
      "Domates sos, mozzarella peyniri, jambon, salam, sosis, mantar, yumurta, turşu biber, zeytin.",
    price: 1050,
    image: asset("item-sufle-QVDYS1Ns.jpg"),
    station: "kitchen",
  },

  // ANA YEMEKLER
  {
    id: "salmone-al-forno",
    name: "Salmone al Forno",
    category: "Ana Yemekler",
    description: "Fırında somon, ıspanak, rezene salatası.",
    price: 1750,
    image: asset("item-dana-bonfile-jLn1MThE.jpg"),
    station: "kitchen",
  },
  {
    id: "filetto-con-salsa-di-funghi",
    name: "Filetto con Salsa di Funghi",
    category: "Ana Yemekler",
    description: "Mantar soslu bonfile.",
    price: 1900,
    image: asset("item-kofte-DoMg9RGC.jpg"),
    station: "kitchen",
  },

  // TATLILAR
  {
    id: "tiramisu",
    name: "Tiramisu",
    category: "Tatlılar",
    description: "Geleneksel İtalyan tiramisu.",
    price: 590,
    image: asset("item-spritz-IErTF-oo.jpg"),
    station: "kitchen",
  },
  {
    id: "strudel-di-mele",
    name: "Strudel di Mele",
    category: "Tatlılar",
    description: "Elmalı tatlı.",
    price: 590,
    image: asset("item-sutlac-bkp4RXW5.jpg"),
    station: "kitchen",
  },

  // İÇECEKLER (Bevande)
  {
    id: "soda",
    name: "Soda",
    category: "İçecekler",
    subcategory: "Soğuk İçecekler",
    description: "Soda 33cl.",
    price: 180,
    image: asset("item-soda.jpg"),
    station: "bar",
  },
  {
    id: "taze-portakal-suyu",
    name: "Taze Portakal Suyu",
    category: "İçecekler",
    subcategory: "Soğuk İçecekler",
    description: "Taze sıkılmış portakal suyu.",
    price: 340,
    image: asset("item-orange-juice.jpg"),
    station: "bar",
  },
  {
    id: "coca-cola",
    name: "Coca Cola",
    category: "İçecekler",
    subcategory: "Soğuk İçecekler",
    description: "Soğuk servis edilir.",
    price: 200,
    image: asset("item-cola-5u3EehVv.jpg"),
    station: "bar",
  },
  // BİRALAR
  {
    id: "tuborg-100-malt",
    name: "Tuborg %100 Malt",
    category: "İçecekler",
    subcategory: "Biralar",
    description: "33cl şişe bira.",
    price: 400,
    image: asset("item-efes-BDH2ech-.jpg"),
    station: "bar",
  },
  {
    id: "carlsberg",
    name: "Carlsberg",
    category: "İçecekler",
    subcategory: "Biralar",
    description: "33cl şişe bira.",
    price: 420,
    image: asset("item-bomonti-CqS7qNZy.jpg"),
    station: "bar",
  },
  // ALKOLLÜ
  {
    id: "yeni-raki-tek",
    name: "Yeni Rakı Tek",
    category: "İçecekler",
    subcategory: "Rakı",
    description: "Tek kadeh rakı.",
    price: 570,
    image: asset("item-raki-kadeh-6237h8aj.jpg"),
    station: "bar",
  },
  {
    id: "yeni-raki-duble",
    name: "Yeni Rakı Duble",
    category: "İçecekler",
    subcategory: "Rakı",
    description: "Duble kadeh rakı.",
    price: 800,
    image: asset("item-tekirdag-raki-70-CH64rZd9.jpg"),
    station: "bar",
  },
  // ŞARAPLAR (Wines from Wine Menu PDF)
  {
    id: "house-wine-kadeh",
    name: "Kupa Sofra Şarabı (House Wine) Kadeh",
    category: "İçecekler",
    subcategory: "Sofra Şarapları",
    description: "Kadeh kırmızı/beyaz ev şarabı.",
    price: 650,
    image: asset("item-kirmizi-sarap-DBWOWOua.jpg"),
    station: "bar",
  },
  {
    id: "house-wine-sise",
    name: "Kupa Sofra Şarabı (House Wine) Şişe",
    category: "İçecekler",
    subcategory: "Sofra Şarapları",
    description: "Şişe kırmızı/beyaz ev şarabı.",
    price: 1900,
    image: asset("red-wine.jpg"),
    station: "bar",
  },
  {
    id: "buzbag-klasik-kirmizi-kadeh",
    name: "Buzbağ Klasik Kırmızı - Kadeh",
    category: "İçecekler",
    subcategory: "Kırmızı Şaraplar",
    description: "Elazığ - Diyarbakır yöresi kırmızı şarap.",
    price: 650,
    image: asset("item-beyaz-sarap-DekPuD8n.jpg"),
    station: "bar",
  },
  {
    id: "buzbag-klasik-kirmizi-sise",
    name: "Buzbağ Klasik Kırmızı - Şişe",
    category: "İçecekler",
    subcategory: "Kırmızı Şaraplar",
    description: "Elazığ - Diyarbakır yöresi kırmızı şarap.",
    price: 2800,
    image: asset("item-urla-sunset-Bi9O6K_V.jpg"),
    station: "bar",
  },
  {
    id: "kayra-vintage-sauvignon-blanc-kadeh",
    name: "Kayra Vintage Sauvignon Blanc - Kadeh",
    category: "İçecekler",
    subcategory: "Beyaz Şaraplar",
    description: "Trakya yöresi beyaz şarap.",
    price: 750,
    image: asset("item-negroni-DY1q2fIV.jpg"),
    station: "bar",
  },
  {
    id: "kayra-vintage-sauvignon-blanc-sise",
    name: "Kayra Vintage Sauvignon Blanc - Şişe",
    category: "İçecekler",
    subcategory: "Beyaz Şaraplar",
    description: "Trakya yöresi beyaz şarap.",
    price: 3200,
    image: asset("item-mojito-ZUJAQSpM.jpg"),
    station: "bar",
  },
];
