import { useState } from "react";
import { motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CloudSun,
  Compass,
  FileText,
  Globe,
  MapPin,
  PenTool,
  SlidersHorizontal,
  SunMedium,
} from "lucide-react";
import { Language, translations } from "../i18n";

import heroSolarImg from "../assets/images/hero_solar_architecture_1796279804632.jpg";
import aerialMappingImg from "../assets/images/aerial_rooftop_mapping_1796279806459.jpg";
import engineeringDetailImg from "../assets/images/solar_engineering_detail_1796279807420.jpg";
import modernHomeImg from "../assets/images/modern_clean_home_1796279807951.jpg";

interface LandingPageProps {
  lang: Language;
  onToggleLang: () => void;
  onEnterApp: () => void;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

function ResilientImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-amber-50/40 text-slate-400 p-8 text-center ${className || ""}`}
      >
        <SunMedium size={36} className="text-amber-500/70 mb-3" />
        <span className="text-xs font-medium text-slate-500 max-w-xs">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function LandingPage({ lang, onToggleLang, onEnterApp }: LandingPageProps) {
  const t = translations[lang];
  const isRtl = lang === "fa";
  const DirectionalArrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      className={`min-h-screen bg-[#FAFAFA] text-slate-900 overflow-x-hidden ${isRtl ? "font-persian" : ""}`}
    >
      {/* Top Navigation Bar — Clean 3-Zone Contract */}
      <header className="sticky top-0 z-40 h-16 bg-[#FAFAFA]/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-[1240px] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-6 lg:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#top"
            className="flex items-center gap-2.5 text-slate-900 font-bold text-lg tracking-tight whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-md"
          >
            <span className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
              <SunMedium size={18} strokeWidth={2.2} />
            </span>
            <span>{t.brandName}</span>
          </a>

          {/* Zone 2: Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#about"
              className="hover:text-slate-950 transition-colors duration-150 whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-amber-500"
            >
              {t.navAbout}
            </a>
            <a
              href="#advantages"
              className="hover:text-slate-950 transition-colors duration-150 whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-amber-500"
            >
              {t.navAdvantages}
            </a>
            <a
              href="#how-it-works"
              className="hover:text-slate-950 transition-colors duration-150 whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-amber-500"
            >
              {t.navHowItWorks}
            </a>
            <a
              href="#innovations"
              className="hover:text-slate-950 transition-colors duration-150 whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-amber-500"
            >
              {t.navInnovations}
            </a>
          </nav>

          {/* Zone 3: Language Switch + Single Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Switch language"
            >
              <Globe size={16} className="shrink-0" />
              <span>{lang === "en" ? "فارسی" : "English"}</span>
            </button>
            <button
              type="button"
              onClick={onEnterApp}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <span>{t.openMapStudio}</span>
              <DirectionalArrow size={15} className="shrink-0" />
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="relative pt-10 pb-12 lg:pt-14 lg:pb-16">
          {/* Subtle architectural geometric backdrop shape */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 inset-x-0 h-[460px] bg-gradient-to-b from-slate-100/70 to-transparent -z-10"
          />

          <div className="max-w-[1240px] mx-auto px-5 sm:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              {/* Hero Copy Column */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, ease: EASE_OUT }}
                className="lg:col-span-6 flex flex-col justify-center"
              >
                <p className="text-xs sm:text-sm font-medium text-amber-700 mb-3 tracking-normal">
                  {t.heroKicker}
                </p>

                <h1
                  className={`font-bold text-slate-950 text-[clamp(2rem,3.5vw,3.15rem)] text-balance mb-5 ${
                    isRtl ? "leading-[1.35]" : "leading-[1.12] tracking-tight"
                  }`}
                >
                  {t.heroTitle}
                </h1>

                <p className="text-base sm:text-[16.5px] text-slate-600 leading-relaxed max-w-[54ch] mb-7">
                  {t.heroSubtitle}
                </p>

                <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                  <button
                    type="button"
                    onClick={onEnterApp}
                    className="inline-flex items-center gap-2.5 px-6 py-3 text-sm sm:text-base font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 shadow-sm cursor-pointer whitespace-nowrap"
                  >
                    <span>{t.startMapping}</span>
                    <DirectionalArrow size={18} className="shrink-0" />
                  </button>

                  <a
                    href="#how-it-works"
                    className="inline-flex items-center gap-1.5 text-sm sm:text-base font-medium text-slate-700 hover:text-slate-950 transition-colors duration-150 py-1.5 border-b border-slate-300 hover:border-slate-900 whitespace-nowrap"
                  >
                    {t.learnHowItWorks}
                  </a>
                </div>
              </motion.div>

              {/* Hero Visual Column */}
              <motion.div
                initial={{ opacity: 0, y: 22 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.08, ease: EASE_OUT }}
                className="lg:col-span-6 relative"
              >
                {/* Clean geometric offset frame */}
                <div
                  aria-hidden="true"
                  className="hidden sm:block absolute -bottom-2.5 -end-2.5 w-full h-full rounded-2xl border border-slate-200/90 bg-slate-100/70 -z-10"
                />
                <div className="w-full aspect-[16/10] max-h-[390px] rounded-2xl overflow-hidden border border-slate-200/80 bg-white shadow-sm">
                  <ResilientImage
                    src={heroSolarImg}
                    alt={t.heroImgAlt}
                    className="w-full h-full object-cover transition-transform duration-500 hover:scale-[1.02]"
                  />
                </div>
              </motion.div>
            </div>

            {/* Full-Width 4-Column Key Value Strip */}
            <div className="mt-10 lg:mt-14 py-6 border-y border-slate-200/90 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                { value: t.metric1Value, label: t.metric1Label },
                { value: t.metric2Value, label: t.metric2Label },
                { value: t.metric3Value, label: t.metric3Label },
                { value: t.metric4Value, label: t.metric4Label },
              ].map((item, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="text-xl sm:text-2xl font-bold text-slate-950 tabular-nums tracking-tight">
                    {item.value}
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 2: About the Project */}
        <section id="about" className="py-12 lg:py-16 bg-white border-b border-slate-200/70">
          <div className="max-w-[1240px] mx-auto px-5 sm:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              {/* Aerial Rooftop Photography */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.55, ease: EASE_OUT }}
                className="lg:col-span-6 order-2 lg:order-1"
              >
                <div className="relative rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-50 aspect-[16/11] max-h-[380px]">
                  <ResilientImage
                    src={aerialMappingImg}
                    alt={t.aboutImgAlt}
                    className="w-full h-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                  />
                </div>
              </motion.div>

              {/* Editorial Story Column */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.55, delay: 0.08, ease: EASE_OUT }}
                className="lg:col-span-6 order-1 lg:order-2 space-y-5"
              >
                <p className="text-sm font-semibold text-amber-700">{t.aboutKicker}</p>
                <h2
                  className={`text-2xl sm:text-3xl font-bold text-slate-950 text-balance ${
                    isRtl ? "leading-[1.4]" : "leading-[1.2] tracking-tight"
                  }`}
                >
                  {t.aboutTitle}
                </h2>
                <div className="space-y-3 text-slate-600 text-[15px] leading-relaxed">
                  <p>{t.aboutBody1}</p>
                  <p>{t.aboutBody2}</p>
                </div>

                <div className="pt-4 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 mb-1">
                      {t.aboutPoint1Title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      {t.aboutPoint1Desc}
                    </p>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 mb-1">
                      {t.aboutPoint2Title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      {t.aboutPoint2Desc}
                    </p>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Section 3: Benefits & Advantages (Proportioned Asymmetric Bento Grid — Zero Dead Space) */}
        <section id="advantages" className="py-12 lg:py-16 bg-[#FAFAFA]">
          <div className="max-w-[1240px] mx-auto px-5 sm:px-8">
            <div className="max-w-2xl mb-8 lg:mb-10">
              <p className="text-sm font-semibold text-amber-700 mb-2">{t.advKicker}</p>
              <h2
                className={`text-2xl sm:text-3xl font-bold text-slate-950 text-balance ${
                  isRtl ? "leading-[1.4]" : "leading-[1.2] tracking-tight"
                }`}
              >
                {t.advTitle}
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Row 1 — Marquee Card 1 (7 cols) with Engineering Photography */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.5, ease: EASE_OUT }}
                className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/85 overflow-hidden grid grid-cols-1 sm:grid-cols-12 transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div className="sm:col-span-7 p-6 flex flex-col justify-center gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <CloudSun size={19} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-950 mb-1.5">
                      {t.adv1Title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      {t.adv1Desc}
                    </p>
                  </div>
                </div>
                <div className="sm:col-span-5 h-[190px] sm:h-full sm:max-h-[250px] bg-slate-100">
                  <ResilientImage
                    src={engineeringDetailImg}
                    alt={t.advImgAlt}
                    className="w-full h-full object-cover"
                  />
                </div>
              </motion.div>

              {/* Row 1 — Card 2 (5 cols) */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.5, delay: 0.06, ease: EASE_OUT }}
                className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/85 p-6 flex flex-col justify-center gap-3.5 transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <MapPin size={19} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-950 mb-1.5">
                    {t.adv2Title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {t.adv2Desc}
                  </p>
                </div>
              </motion.div>

              {/* Row 2 — Card 3 (5 cols, naturally compact text-only height) */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.5, delay: 0.08, ease: EASE_OUT }}
                className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/85 p-6 flex flex-col justify-start gap-3.5 transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <SlidersHorizontal size={19} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-950 mb-1.5">
                    {t.adv3Title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {t.adv3Desc}
                  </p>
                </div>
              </motion.div>

              {/* Row 2 — Card 4 (7 cols, naturally compact dark editorial card) */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.5, delay: 0.12, ease: EASE_OUT }}
                className="lg:col-span-7 bg-slate-900 text-white rounded-2xl p-6 flex flex-col justify-start gap-3.5 transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div className="w-9 h-9 rounded-xl bg-white/10 text-amber-400 flex items-center justify-center shrink-0">
                  <FileText size={19} />
                </div>
                <div className="max-w-xl">
                  <h3 className="text-lg font-bold text-white mb-1.5">
                    {t.adv4Title}
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    {t.adv4Desc}
                  </p>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Section 4: How It Works — Compact 3-Step Architectural Band */}
        <section id="how-it-works" className="py-10 lg:py-14 bg-white border-y border-slate-200/70">
          <div className="max-w-[1240px] mx-auto px-5 sm:px-8">
            <div className="max-w-2xl mb-8 lg:mb-10">
              <p className="text-sm font-semibold text-amber-700 mb-2">{t.howKicker}</p>
              <h2
                className={`text-2xl sm:text-3xl font-bold text-slate-950 text-balance ${
                  isRtl ? "leading-[1.4]" : "leading-[1.2] tracking-tight"
                }`}
              >
                {t.howTitle}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
              {[
                {
                  num: t.step1Num,
                  title: t.step1Title,
                  desc: t.step1Desc,
                  Icon: Compass,
                },
                {
                  num: t.step2Num,
                  title: t.step2Title,
                  desc: t.step2Desc,
                  Icon: PenTool,
                },
                {
                  num: t.step3Num,
                  title: t.step3Title,
                  desc: t.step3Desc,
                  Icon: BarChart3,
                },
              ].map((step, idx) => (
                <motion.div
                  key={step.num}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.45, delay: idx * 0.08, ease: EASE_OUT }}
                  className="pt-5 border-t border-slate-200 flex flex-col gap-3 group"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-amber-700 tabular-nums">
                      {step.num}.
                    </span>
                    <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 group-hover:bg-amber-50 group-hover:text-amber-600 transition-colors duration-200 flex items-center justify-center">
                      <step.Icon size={17} />
                    </span>
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-950">{step.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {step.desc}
                  </p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 5: Our Work & Innovations */}
        <section id="innovations" className="py-12 lg:py-16 bg-[#FAFAFA]">
          <div className="max-w-[1240px] mx-auto px-5 sm:px-8">
            <div className="relative rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-900 aspect-[16/8] sm:aspect-[16/6.5] max-h-[360px] mb-8">
              <ResilientImage
                src={modernHomeImg}
                alt={t.innovImgAlt}
                className="w-full h-full object-cover"
              />
              {/* Measured contrast scrim for legible overlay copy */}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8 lg:p-10">
                <p className="text-xs sm:text-sm font-medium text-amber-300 mb-1.5">
                  {t.innovKicker}
                </p>
                <h2
                  className={`text-xl sm:text-2xl lg:text-3xl font-bold text-white max-w-2xl text-balance mb-1.5 ${
                    isRtl ? "leading-[1.4]" : "leading-[1.18] tracking-tight"
                  }`}
                >
                  {t.innovTitle}
                </h2>
                <p className="text-sm text-slate-200 max-w-2xl leading-relaxed hidden sm:block">
                  {t.innovSubtitle}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                { title: t.innov1Title, desc: t.innov1Desc },
                { title: t.innov2Title, desc: t.innov2Desc },
                { title: t.innov3Title, desc: t.innov3Desc },
              ].map((item, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <h3 className="text-base font-bold text-slate-950 mb-1.5">
                    {item.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Final Conversion CTA Section — Sleek & Compact */}
        <section className="py-9 lg:py-11 bg-white border-t border-slate-200/80">
          <div className="max-w-[1240px] mx-auto px-5 sm:px-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="max-w-2xl">
              <h2
                className={`text-xl sm:text-2xl font-bold text-slate-950 text-balance mb-1.5 ${
                  isRtl ? "leading-[1.4]" : "leading-[1.2] tracking-tight"
                }`}
              >
                {t.ctaTitle}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {t.ctaSubtitle}
              </p>
            </div>
            <div className="shrink-0">
              <button
                type="button"
                onClick={onEnterApp}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm sm:text-base font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 shadow-sm cursor-pointer whitespace-nowrap"
              >
                <span>{t.startMapping}</span>
                <DirectionalArrow size={17} className="shrink-0" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Minimal Footer */}
      <footer className="bg-[#FAFAFA] border-t border-slate-200/80 py-5">
        <div className="max-w-[1240px] mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500">
          <div className="flex items-center gap-2.5 text-slate-800 font-semibold">
            <SunMedium size={18} className="text-amber-500" />
            <span>{t.brandName}</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="text-xs font-normal text-slate-500">{t.footerNote}</span>
          </div>

          <div className="flex items-center gap-5 text-xs sm:text-sm">
            <button
              type="button"
              onClick={onToggleLang}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              {lang === "en" ? "نسخه فارسی" : "English"}
            </button>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>{t.footerCopyright}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
