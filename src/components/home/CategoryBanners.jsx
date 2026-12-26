import Container from "../ui/Container";
import CategoryCard from "./CategoryCard";
import MobileAutoSlider from "../ui/MobileAutoSlider";

import nicheWebp from "../../assets/images/niche.webp";
import nicheJpg from "../../assets/images/niche.jpg";
import designerWebp from "../../assets/images/designer.webp";
import designerJpg from "../../assets/images/designer.jpg";
import orientalWebp from "../../assets/images/oriental.webp";
import orientalJpg from "../../assets/images/oriental.jpg";

/**
 * Curated category collections data
 * Easily editable copy, tags, images, and links
 */
const categoryCardsData = [
  {
    title: "Niche Royalty",
    tag: "HAUTE PARFUMERIE",
    description: "Rare, artisanal masterpieces. Feat. MFK, Xerjoff, Kilian & Creed.",
    link: "/products?category=Niche",
    image: nicheWebp,
    imageFallback: nicheJpg,
    alt: "Niche Royalty luxury fragrances featuring Xerjoff Naxos, Creed Aventus, and Baccarat Rouge 540",
    gradient: "from-[#221408]/90 via-[#170e06]/60 to-transparent",
    accent: "#c6a15b",
  },
  {
    title: "Designer Fragrances",
    tag: "HIGH FASHION",
    description: "Timeless signatures from Tom Ford, Dior, YSL, Chanel & Givenchy.",
    link: "/products?category=Designer",
    image: designerWebp,
    imageFallback: designerJpg,
    alt: "Designer Fragrances featuring Tom Ford Oud Wood, Sauvage Dior, YSL Y, and Bleu de Chanel",
    gradient: "from-[#0d1624]/90 via-[#09101b]/60 to-transparent",
    accent: "#a3b8cc",
  },
  {
    title: "Middle Eastern Powerhouses",
    tag: "ORIENTAL & OUD",
    description: "Rich ambers and smoky ouds. Feat. Hawas, Afnan & Lattafa.",
    link: "/products?category=Middle eastern",
    image: orientalWebp,
    imageFallback: orientalJpg,
    alt: "Middle Eastern Powerhouses fragrances featuring Khamrah Qahwa, Hawas Ice, and 9pm Elixir",
    gradient: "from-[#240b18]/90 via-[#190710]/60 to-transparent",
    accent: "#d4a373",
  },
];

export default function CategoryBanners() {
  return (
    <section className="bg-[#151512] pt-8 sm:pt-10 pb-10 sm:pb-28 border-b border-white/10">
      <Container>
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-7 sm:mb-16">
          <p className="text-xs uppercase tracking-[0.25em] text-[#c6a15b] font-medium mb-3">
            Curated Fragrance Worlds
          </p>
          <h2 className="font-display text-4xl sm:text-5xl text-[#f4efe6]">
            Shop by Collection
          </h2>
          <p className="mt-3 text-xs sm:text-sm text-[#8e8a82]">
            Whether you desire avant-garde niche artistry, magnetic designer charm, or potent oriental sillage.
          </p>
        </div>

        {/* Mobile Auto-Slider with Side Arrows */}
        <div className="md:hidden">
          <MobileAutoSlider
            items={categoryCardsData}
            getKey={(cat) => cat.title}
            ariaLabel="Shop by collection carousel"
            intervalMs={4200}
            arrowTopClass="top-[42%] -translate-y-1/2"
            renderItem={(category, index) => (
              <CategoryCard category={category} index={index} disableReveal />
            )}
          />
        </div>

        {/* Desktop Category Cards Grid */}
        <div className="hidden md:grid md:grid-cols-3 gap-6 lg:gap-8">
          {categoryCardsData.map((category, index) => (
            <CategoryCard
              key={category.title}
              category={category}
              index={index}
            />
          ))}
        </div>
      </Container>
    </section>
  );
}
