import { Link } from "react-router-dom";
import { Search, Droplets, Package } from "lucide-react";
import Container from "../ui/Container";

const PROCESS_STEPS = [
  {
    step: "01",
    icon: Search,
    title: "Choose Your Scent",
    description:
      "Browse 90+ authentic fragrances across niche, designer, and Middle Eastern houses. Pick your size.",
  },
  {
    step: "02",
    icon: Droplets,
    title: "We Hygienically Decant",
    description:
      "Each perfume is drawn with one dedicated sterile syringe inside our air-purified studio—sealed and labelled.",
  },
  {
    step: "03",
    icon: Package,
    title: "Delivered to Your Door",
    description:
      "Packed safely in leak-proof glass atomizers and dispatched fast—ready to spray, wear, and test.",
  },
];

const SIZE_TIERS = [
  {
    size: "2 ml",
    title: "The first impression",
    subtitle: "For a few considered wears.",
  },
  {
    size: "5 ml",
    title: "A little more time",
    subtitle: "Get to know it, day and night.",
  },
  {
    size: "10 ml",
    title: "Your everyday companion",
    subtitle: "A favourite, wherever you go.",
  },
];

export default function DecantGuide() {
  return (
    <div className="bg-[#11110f] text-[#f4efe6]">
      {/* ─── Section 1: THE PROCESS / How Decanting Works ─── */}
      <section
        aria-labelledby="how-decanting-works"
        className="py-16 sm:py-24 border-b border-white/10"
      >
        <Container>
          <div className="mx-auto max-w-xl text-center">
            <p className="text-[10px] sm:text-[11px] uppercase tracking-[0.28em] text-[#c6a15b]">
              The Process
            </p>
            <h2
              id="how-decanting-works"
              className="mt-3 font-display text-3xl sm:text-5xl text-[#f4efe6]"
            >
              How Decanting Works
            </h2>
            <div
              aria-hidden="true"
              className="mx-auto mt-4 h-px w-10 bg-[#c6a15b]/55"
            />
            <p className="mt-4 text-xs sm:text-sm text-[#8e8a82]">
              Three simple steps between you and your perfect fragrance.
            </p>
          </div>

          {/* 3-Step Horizontal Timeline */}
          <div className="relative mt-12 sm:mt-16 grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-8">
            {/* Subtle connecting rule behind icons on desktop */}
            <div
              aria-hidden="true"
              className="hidden md:block absolute top-6 left-[16.66%] right-[16.66%] h-px bg-white/10"
            />

            {PROCESS_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="relative flex flex-col items-center text-center px-2"
                >
                  <div className="relative z-10 flex h-12 w-12 items-center justify-center border border-white/15 bg-[#161614] text-[#c6a15b]">
                    <Icon size={18} strokeWidth={1.5} />
                    <span className="absolute -right-5 -top-1 font-sans text-[10px] tracking-widest text-[#8e8a82]/60">
                      {item.step}
                    </span>
                  </div>

                  <h3 className="mt-5 font-display text-xl sm:text-2xl text-[#f4efe6]">
                    {item.title}
                  </h3>

                  <p className="mt-2 max-w-xs text-xs leading-relaxed text-[#8e8a82]">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </Container>
      </section>

      {/* ─── Section 2: THE ART OF THE DECANT ─── */}
      <section
        aria-labelledby="art-of-the-decant"
        className="py-16 sm:py-24 lg:py-28 border-b border-white/10"
      >
        <Container>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
            {/* Left: Clean Editorial Bottle Photography */}
            <div className="lg:col-span-5 xl:col-span-5">
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#161614] aspect-square">
                <img
                  src="/images/guide/decant-trio-dark.jpg"
                  alt="2 ml, 5 ml, and 10 ml clear glass perfume decant atomizers with matte black caps on dark stone"
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            {/* Right: Minimal Typography & Hairline Size Rows */}
            <div className="lg:col-span-7 xl:col-span-7 space-y-6">
              <div>
                <p className="text-[10px] sm:text-[11px] uppercase tracking-[0.28em] text-[#c6a15b]">
                  The Art of the Decant
                </p>
                <h2
                  id="art-of-the-decant"
                  className="mt-3 font-display text-3xl sm:text-5xl text-[#f4efe6] leading-[1.12]"
                >
                  Find your fragrance.
                  <br />
                  Before the full bottle.
                </h2>
                <p className="mt-4 max-w-lg text-xs sm:text-sm leading-relaxed text-[#8e8a82]">
                  A decant is a smaller portion of an original perfume, transferred into a travel-friendly atomizer. Wear it on your skin. Live with it. Let your next signature find you.
                </p>
              </div>

              <div className="divide-y divide-white/10 border-y border-white/10">
                {SIZE_TIERS.map((tier) => (
                  <div
                    key={tier.size}
                    className="py-4 sm:py-5 flex items-baseline gap-6 sm:gap-10"
                  >
                    <span className="font-display text-xl sm:text-2xl text-[#f4efe6] whitespace-nowrap min-w-[54px] sm:min-w-[64px]">
                      {tier.size}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium text-[#f4efe6]">
                        {tier.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[#8e8a82]">
                        {tier.subtitle}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2">
                <Link
                  to="/products"
                  className="rounded-2xl inline-flex items-center justify-center bg-[#c6a15b] hover:bg-[#d8c08a] text-[#11110f] px-8 py-3.5 font-sans text-[11px] font-semibold uppercase tracking-[0.2em] transition-colors"
                >
                  Start Your Discovery
                </Link>
              </div>
            </div>
          </div>
        </Container>
      </section>
    </div>
  );
}
