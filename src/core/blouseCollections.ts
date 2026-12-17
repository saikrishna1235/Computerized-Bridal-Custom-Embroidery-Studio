export interface LuxuryBlouseCollection {
  id: string;
  shortTitle: string;
  subtitle: string;
  neckShape: string;
  fabricHex: string;
  fabricName: string;
  threadColors: [string, string, string, string];
  sampleBasePath: string;
}

export const LUXURY_BLOUSE_COLLECTIONS: LuxuryBlouseCollection[] = [
  {
    id: "01_Mayuri_Royal_Peacock",
    shortTitle: "01 · Mayuri Royal Peacock",
    subtitle: "Facing Peacocks & Kasu Plumes",
    neckShape: "U-Neck",
    fabricHex: "#5B1622",
    fabricName: "Bridal Maroon Silk",
    threadColors: ["#E0AF24", "#D81B60", "#1B7F4C", "#7B2CBF"],
    sampleBasePath: "/collections/01_Mayuri_Royal_Peacock",
  },
  {
    id: "02_Kanjeevaram_Temple_Zari",
    shortTitle: "02 · Kanjeevaram Temple Zari",
    subtitle: "Temple Gopuram Spires & Kasu",
    neckShape: "Round Neck",
    fabricHex: "#4C121D",
    fabricName: "Temple Crimson Silk",
    threadColors: ["#DDA621", "#C81E3A", "#0D9488", "#7C2D12"],
    sampleBasePath: "/collections/02_Kanjeevaram_Temple_Zari",
  },
  {
    id: "03_Maggam_Kundan_Jaal",
    shortTitle: "03 · Maggam Kundan Jaal",
    subtitle: "Full Quilted Diamond Jaal & Pearls",
    neckShape: "U-Neck",
    fabricHex: "#381330",
    fabricName: "Royal Plum Silk",
    threadColors: ["#E8BA2E", "#E11D48", "#3F7D20", "#F4EAD5"],
    sampleBasePath: "/collections/03_Maggam_Kundan_Jaal",
  },
  {
    id: "04_Kallidar_Lotus_VNeck",
    shortTitle: "04 · Kallidar Lotus V-Neck",
    subtitle: "Sacred Kamal Mandalas & Tassels",
    neckShape: "V-Neck",
    fabricHex: "#141E38",
    fabricName: "Midnight Navy Silk",
    threadColors: ["#E3B842", "#EC4899", "#10B981", "#A855F7"],
    sampleBasePath: "/collections/04_Kallidar_Lotus_VNeck",
  },
  {
    id: "05_Rajasthani_Chandbali_Jhumka",
    shortTitle: "05 · Rajasthani Chandbali",
    subtitle: "Square Neck & Jhumka Chandeliers",
    neckShape: "Square Neck",
    fabricHex: "#6B1239",
    fabricName: "Rani Magenta Silk",
    threadColors: ["#F59E0B", "#FB7185", "#16A34A", "#3B82F6"],
    sampleBasePath: "/collections/05_Rajasthani_Chandbali_Jhumka",
  },
  {
    id: "06_Swarna_Mango_Kalka",
    shortTitle: "06 · Swarna Mango Kalka",
    subtitle: "Grand Tatami Paisleys & Scrolls",
    neckShape: "U-Neck",
    fabricHex: "#0B3B2E",
    fabricName: "Peacock Emerald Silk",
    threadColors: ["#E5B429", "#EF4444", "#34D399", "#A855F7"],
    sampleBasePath: "/collections/06_Swarna_Mango_Kalka",
  },
  {
    id: "07_Peshwai_Paithani_Flora",
    shortTitle: "07 · Peshwai Paithani",
    subtitle: "Mor-Bangdi Peacocks & Lotus",
    neckShape: "U-Neck",
    fabricHex: "#311042",
    fabricName: "Paithani Purple Silk",
    threadColors: ["#EAB308", "#DB2777", "#22C55E", "#06B6D4"],
    sampleBasePath: "/collections/07_Peshwai_Paithani_Flora",
  },
  {
    id: "08_Champagne_Ivory_Rose",
    shortTitle: "08 · Champagne Ivory Rose",
    subtitle: "Boat-Round Pastel Roses & Pearls",
    neckShape: "Boat-Round",
    fabricHex: "#E8DEC8",
    fabricName: "Warm Champagne Ivory",
    threadColors: ["#B8860B", "#BE185D", "#047857", "#6D28D9"],
    sampleBasePath: "/collections/08_Champagne_Ivory_Rose",
  },
  {
    id: "09_Shahi_Meenakari_Garden",
    shortTitle: "09 · Shahi Meenakari Garden",
    subtitle: "Enamel Twin-Tone Kalkas & Vines",
    neckShape: "U-Neck",
    fabricHex: "#122347",
    fabricName: "Sapphire Cobalt Silk",
    threadColors: ["#E5B429", "#E11D48", "#059669", "#0EA5E9"],
    sampleBasePath: "/collections/09_Shahi_Meenakari_Garden",
  },
  {
    id: "10_Padmavati_Maharani_Grand",
    shortTitle: "10 · Padmavati Maharani",
    subtitle: "Heavy Zardozi + Peacocks + Jaal",
    neckShape: "Bridal U",
    fabricHex: "#69141E",
    fabricName: "Sindoor Regal Silk",
    threadColors: ["#E7B82A", "#EC4899", "#15803D", "#F4EAD5"],
    sampleBasePath: "/collections/10_Padmavati_Maharani_Grand",
  },
  {
    id: "11_Royal_Doli_Palki_Bridal",
    shortTitle: "11 · Royal Doli Palki Bridal",
    subtitle: "Jharokha Palki Baraat & Swag Sleeves",
    neckShape: "Jharokha Keyhole",
    fabricHex: "#0B1248",
    fabricName: "Royal Midnight Navy Silk",
    threadColors: ["#E7BA36", "#C87624", "#D8A82A", "#FAF2DC"],
    sampleBasePath: "/collections/11_Royal_Doli_Palki_Bridal",
  },
];
