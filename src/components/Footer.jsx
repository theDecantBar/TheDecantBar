import { Link } from "react-router-dom";
import { Mail, MapPin } from "lucide-react";
import Container from "./ui/Container";

const SHOP_LINKS = [
  { label: "All Fragrances", to: "/shop" },
  { label: "Partial Bottles", to: "/partial-bottles" },
  { label: "Retail Packs", to: "/retail-packs" },
  { label: "Discovery Sets", to: "/discovery-sets" },
  { label: "Niche Royalty", to: "/products?category=Niche" },
  { label: "Designer Fragrances", to: "/products?category=Designer" },
  { label: "Middle Eastern", to: "/products?category=Middle%20eastern" },
];

const GENDER_LINKS = [
  { label: "Men", to: "/shop?gender=Men" },
  { label: "Women", to: "/shop?gender=Women" },
  { label: "Unisex", to: "/shop?gender=Unisex" },
];

const EXPLORE_LINKS = [
  { label: "Our Story", to: "/about" },
  { label: "Customer Reviews", to: "/reviews" },
  { label: "My Wishlist", to: "/wishlist" },
  { label: "My Orders & Account", to: "/account" },
  { label: "Shopping Bag", to: "/cart" },
  { label: "Contact Us", to: "/contact" },
];

const CARE_LINKS = [
  { label: "Frequently Asked Questions", to: "/faq" },
  { label: "Shipping & Delivery", to: "/shipping" },
  { label: "Refunds & Returns", to: "/refund-policy" },
  { label: "Privacy Policy", to: "/privacy" },
  { label: "Terms & Conditions", to: "/terms" },
];

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-[#c6a15b]/25 bg-[#121210] text-[#c5c1b9]">
      <Container className="py-12 lg:py-16">
        {/* Main Footer Layout */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-10">
          {/* Brand, Concierge & Social Column */}
          <div className="lg:col-span-4 space-y-4">
            <Link
              to="/"
              className="inline-block transition-opacity hover:opacity-90"
              aria-label="The Decant Bar home"
            >
              <img
                src="/images/brand/decant-bar-logo.png"
                alt="The Decant Bar"
                className="h-10 w-auto object-contain"
              />
            </Link>

            <p className="max-w-sm text-xs leading-6 text-[#8e8a82]">
              Authentic luxury and niche perfumes, hygienically hand-decanted
              into travel-ready glass atomizers. Experience rare scents, a
              little at a time.
            </p>

            <div className="space-y-2 pt-1 text-xs text-[#c5c1b9]">
              <a
                href="mailto:thedecantbarofficial@gmail.com"
                className="inline-flex items-center gap-2 transition-colors hover:text-[#c6a15b]"
              >
                <Mail size={14} className="text-[#c6a15b] shrink-0" />
                <span>thedecantbarofficial@gmail.com</span>
              </a>

              <div className="flex items-center gap-2 text-[#8e8a82]">
                <MapPin size={14} className="text-[#c6a15b] shrink-0" />
                <span>Chandigarh, India · Pan-India Dispatch</span>
              </div>
            </div>

            <p className="pt-1 text-[11px] uppercase tracking-[0.2em] text-[#c6a15b] font-medium">
              ✦ Authentic Luxury · By the Drop ✦
            </p>
          </div>

          {/* Navigation Columns (2-column compact grid on mobile, 3 balanced columns on tablet/desktop) */}
          <div className="lg:col-span-8 grid grid-cols-2 gap-8 sm:grid-cols-3">
            {/* Shop Column */}
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#f4efe6]">
                Shop
              </h3>

              <ul className="mt-4 space-y-2.5 text-xs">
                {SHOP_LINKS.map((item) => (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      className="transition-colors hover:text-[#c6a15b]"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
                <li className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#8e8a82]">
                  {GENDER_LINKS.map((g, idx) => (
                    <span key={g.to} className="inline-flex items-center gap-2">
                      {idx > 0 && <span className="text-white/20">/</span>}
                      <Link
                        to={g.to}
                        className="transition-colors hover:text-[#c6a15b]"
                      >
                        {g.label}
                      </Link>
                    </span>
                  ))}
                </li>
              </ul>
            </div>

            {/* Explore Column */}
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#f4efe6]">
                Explore
              </h3>

              <ul className="mt-4 space-y-2.5 text-xs">
                {EXPLORE_LINKS.map((item) => (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      className="transition-colors hover:text-[#c6a15b]"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Customer Care & Legal Column */}
            <div className="col-span-2 sm:col-span-1">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#f4efe6]">
                Customer Care
              </h3>

              <ul className="mt-4 grid grid-cols-2 sm:grid-cols-1 gap-x-6 gap-y-2.5 text-xs">
                {CARE_LINKS.map((item) => (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      className="transition-colors hover:text-[#c6a15b]"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom Legal & Payment Trust Strip */}
        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-[11px] text-[#8e8a82] md:flex-row">
          <p>© {currentYear} The Decant Bar. All rights reserved.</p>

          <p className="text-center tracking-wide text-[#a8a298]">
            100% Authentic Bottles · Secure Payments via UPI, Cards &amp; Cashfree
          </p>

          <p className="tracking-wide text-[#c6a15b]/90">
            Less Commitment. More Discovery.
          </p>
        </div>
      </Container>
    </footer>
  );
}
