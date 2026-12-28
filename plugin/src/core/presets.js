const DESIGN_PRESETS = [
  {
    id: "medical_dental",
    title: "إعلان طبي وتجميلي",
    subtitle: "تبييض أسنان، عيادات، عناية",
    recommendedFont: "Cairo",
    fallbackFont: "Tajawal",
    visualDirection:
      "Clean luxury medical & aesthetic studio look, realistic friendly Arab model with authentic radiant smile, pristine pearl-white & royal-cyan/gold accents, soft clinical rim lighting, ultra-trustworthy agency poster composition",
    exampleIdea:
      "أريد تصميم إعلان تبييض أسنان احترافي في عيادة فخمة بشخصية عربية حقيقية وابتسامة مشرقة مع عرض خصم وزر حجز"
  },
  {
    id: "social_ad",
    title: "بوستر سوشيال ميديا",
    subtitle: "حملات إعلانية، عروض، تسويق",
    recommendedFont: "Cairo",
    fallbackFont: "Almarai",
    visualDirection:
      "High-converting modern Arabic social media campaign poster, bold typography hierarchy, dramatic studio lighting, dynamic depth with floating 3D accents and clear CTA badge",
    exampleIdea:
      "تصميم بوستر إعلاني لعرض تخفيضات نهاية الموسم لمتجر ساعات فاخرة مع خلفية داكنة ولمسات ذهبية"
  },
  {
    id: "restaurant_food",
    title: "إعلان مطاعم وأغذية",
    subtitle: "وجبات، مقاهي، حلويات فاخرة",
    recommendedFont: "Tajawal",
    fallbackFont: "Cairo",
    visualDirection:
      "Mouth-watering commercial food photography poster, warm appetizing golden-amber rim lighting, rich dark slate or warm wood ambiance, steam & spice motion elements, bold Arabic promo offer",
    exampleIdea:
      "إعلان برجر مشوي على الفحم مع جبنة ذائبة وبطاطس مقرمشة وعرض وجبة العائلة بسعر مميز"
  },
  {
    id: "real_estate",
    title: "إعلان عقارات فاخرة",
    subtitle: "فلل، شقق، مشاريع استثمارية",
    recommendedFont: "IBM Plex Sans Arabic",
    fallbackFont: "Cairo",
    visualDirection:
      "Ultra-luxury architectural real estate campaign, golden-hour twilight lighting, obsidian-navy & champagne-gold identity, clean architectural grid, refined Arabic headlines and payment plan badge",
    exampleIdea:
      "إعلان مشروع فلل سكنية فاخرة بتصميم مودرن مع مسبح خاص وتقسيط مريح بدون دفعة أولى"
  },
  {
    id: "ecommerce_product",
    title: "إعلان منتجات وعطور",
    subtitle: "عطور، إلكترونيات، أزياء",
    recommendedFont: "Amiri",
    fallbackFont: "Cairo",
    visualDirection:
      "High-fashion commercial product hero shot on sculpted stone/marble podium, volumetric studio spotlight, crisp reflections, subtle floating botanical or gold particles, refined Arabic luxury branding",
    exampleIdea:
      "تصميم إعلان عطر عود عربي فاخر على قاعدة رخامية سوداء مع إضاءة ذهبية دافئة وتوصيل مجاني"
  },
  {
    id: "character_concept",
    title: "شخصيات وفن مفاهيمي",
    subtitle: "ألعاب، قصص، أبطال 3D",
    recommendedFont: "Aref Ruqaa",
    fallbackFont: "Cairo",
    visualDirection:
      "Epic cinematic concept art & character design sheet, strong silhouette, rich authentic cultural attire details, layered foreground/midground/background depth, atmospheric volumetric lighting",
    exampleIdea:
      "[01:BG] قلعة عربية فوق جبل عند الغروب [02:POSE] فارس عربي بشموخ [04:OUTFIT] درع وعباءة مطرزة بالذهب [06:VFX] شرارات ضوئية سينمائية"
  },
  {
    id: "event_luxury",
    title: "دعوة وفعالية فخمة",
    subtitle: "مؤتمرات، حفلات، تهنئة",
    recommendedFont: "Amiri",
    fallbackFont: "Aref Ruqaa",
    visualDirection:
      "Royal luxury Arab event & invitation poster, subtle geometric arabesque accents, deep emerald or midnight obsidian background with 3D metallic gold lighting and balanced calligraphic Arabic typography",
    exampleIdea:
      "تصميم بوستر مؤتمر الابتكار والتصميم الرقمي العربي 2026 بتصميم فخم ثلاثي الأبعاد"
  }
];

function getPresetById(id) {
  return DESIGN_PRESETS.find((p) => p.id === id) || DESIGN_PRESETS[0];
}

module.exports = {
  DESIGN_PRESETS,
  getPresetById
};
