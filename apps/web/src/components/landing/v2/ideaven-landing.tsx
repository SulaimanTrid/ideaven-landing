"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n/i18n";
import { EN, EN_ATTRS, EN_META, ID_META } from "./landing-dictionary";
import { initHeroParticles } from "./ideaven-hero-particles";
import { initLandingMotion } from "./ideaven-landing-fx";
import { initGameStage } from "./ideaven-game-stage";
import { initEcosystemChart } from "./ideaven-ecosystem-chart";
import { LANDING_HTML } from "./landing-markup";
import "@/app/landing/landing.css";
import "@/app/landing/landing-motion.css";

/**
 * IDEAVEN landing page (replaces the old marketing landing on "/").
 *
 * The markup comes verbatim from the standalone landing design (scoped CSS
 * under `.ideaven-landing`), while language state is driven by the app-wide
 * I18nProvider and internal links are routed through Next's router.
 */
export function IdeavenLanding() {
  const rootRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { locale, setLocale } = useI18n();
  const originalText = useRef(new WeakMap<Node, string>());
  const originalAttrs = useRef(new WeakMap<Element, Record<string, string | null>>());

  // Language: translate the landing DOM from the shared app locale.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const isEn = locale === "en";
    const meta = isEn ? EN_META : ID_META;

    const applyMeta = () => {
      if (document.documentElement.lang !== locale) document.documentElement.lang = locale;
      if (document.title !== meta.title) document.title = meta.title;
      const setMeta = (selector: string, value: string) => {
        document.querySelectorAll(selector).forEach((el) => {
          if (el.getAttribute("content") !== value) el.setAttribute("content", value);
        });
      };
      setMeta('meta[name="description"]', meta.description);
      setMeta('meta[property="og:title"]', meta.title);
      setMeta('meta[name="twitter:title"]', meta.title);
      setMeta('meta[property="og:description"]', meta.description);
      setMeta('meta[name="twitter:description"]', meta.description);
      setMeta('meta[itemprop="description"]', meta.description);
      setMeta('meta[property="og:locale"]', meta.locale);
      setMeta('meta[property="og:locale:alternate"]', isEn ? "id_ID" : "en_US");
    };
    applyMeta();

    // Next.js streams its metadata elements after hydration and React 19
    // re-commits the SSR title/meta, which would undo the language switch.
    // Keep the browser title/description in sync while the landing is mounted.
    let metaRaf = 0;
    const scheduleMeta = () => {
      cancelAnimationFrame(metaRaf);
      metaRaf = requestAnimationFrame(applyMeta);
    };
    const headObserver = new MutationObserver(scheduleMeta);
    headObserver.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["content", "name", "property"],
    });
    const bodyObserver = new MutationObserver(scheduleMeta);
    bodyObserver.observe(document.body, { childList: true });

    // Visible text
    const textMap = originalText.current;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue?.trim()) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (["SCRIPT", "STYLE", "NOSCRIPT"].includes(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (parent.closest("[data-lang-label]")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes: Node[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (!textMap.has(node)) textMap.set(node, node.nodeValue ?? "");
      const source = textMap.get(node) ?? "";
      const key = source.trim();
      const match = source.match(/^(\s*)[\s\S]*?(\s*)$/);
      const lead = match?.[1] ?? "";
      const trail = match?.[2] ?? "";
      if (isEn && Object.prototype.hasOwnProperty.call(EN, key)) {
        node.nodeValue = lead + EN[key] + trail;
      } else {
        node.nodeValue = source;
      }
    }

    // Attribute text (alt, aria-label, title)
    const attrMap = originalAttrs.current;
    root.querySelectorAll("[alt], [aria-label], [title]").forEach((el) => {
      if (el.closest(".lang-toggle") || el.closest("[data-set-lang]") || el.closest("#mobile-menu-button")) return;
      if (!attrMap.has(el)) {
        attrMap.set(el, {
          alt: el.getAttribute("alt"),
          "aria-label": el.getAttribute("aria-label"),
          title: el.getAttribute("title"),
        });
      }
      const src = attrMap.get(el);
      if (!src) return;
      for (const attr of ["alt", "aria-label", "title"]) {
        if (src[attr] == null) continue;
        const key = (src[attr] ?? "").trim();
        el.setAttribute(attr, isEn && EN_ATTRS[key] ? EN_ATTRS[key] : (src[attr] ?? ""));
      }
    });

    // Language switch labels
    root.querySelectorAll<HTMLElement>("[data-lang-label]").forEach((el) => {
      const inMobile = Boolean(el.closest("#mobile-menu"));
      el.textContent = isEn ? (inMobile ? "Bahasa Indonesia" : "ID") : inMobile ? "English" : "EN";
    });
    root.querySelectorAll<HTMLElement>(".lang-toggle").forEach((btn) => {
      btn.setAttribute("aria-label", isEn ? "Switch language to Indonesian" : "Ganti bahasa ke Inggris");
    });
    root.querySelectorAll<HTMLElement>("[data-set-lang]").forEach((btn) => {
      const active = btn.getAttribute("data-set-lang") === locale;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    // Mobile menu button label stays in sync
    const menuBtn = root.querySelector<HTMLElement>("#mobile-menu-button");
    if (menuBtn) {
      const open = menuBtn.getAttribute("aria-expanded") === "true";
      menuBtn.setAttribute(
        "aria-label",
        isEn ? (open ? "Close navigation menu" : "Open navigation menu") : open ? "Tutup menu navigasi" : "Buka menu navigasi",
      );
    }

    return () => {
      cancelAnimationFrame(metaRaf);
      headObserver.disconnect();
      bodyObserver.disconnect();
    };
  }, [locale]);

  // Language toggle buttons call the app-wide locale setter.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onLangClick = (event: Event) => {
      const target = event.currentTarget as HTMLElement;
      const setTo = target.getAttribute("data-set-lang");
      if (setTo === "id" || setTo === "en") {
        setLocale(setTo);
        return;
      }
      setLocale(locale === "en" ? "id" : "en");
    };
    const buttons = root.querySelectorAll<HTMLElement>(".lang-toggle, [data-set-lang]");
    buttons.forEach((btn) => btn.addEventListener("click", onLangClick));
    return () => buttons.forEach((btn) => btn.removeEventListener("click", onLangClick));
  }, [locale, setLocale]);

  // Mobile navigation and morphing header (ported from the landing source).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const menuButton = root.querySelector<HTMLElement>("#mobile-menu-button");
    const mobileMenu = root.querySelector<HTMLElement>("#mobile-menu");
    const menuIcon = root.querySelector<HTMLElement>("#menu-icon");
    const navbar = root.querySelector<HTMLElement>(".morphing-navbar");
    let menuOpen = false;

    const isEn = () => document.documentElement.lang === "en";

    const openMenu = () => {
      if (!mobileMenu) return;
      mobileMenu.classList.remove("hidden");
      document.body.style.overflow = "hidden";
      menuButton?.setAttribute("aria-expanded", "true");
      menuButton?.setAttribute("aria-label", isEn() ? "Close navigation menu" : "Tutup menu navigasi");
      navbar?.classList.add("menu-open");
      if (menuIcon) menuIcon.className = "fa fa-times h-6 w-6 transition-all duration-300";
    };

    const closeMenu = () => {
      if (!mobileMenu) return;
      mobileMenu.classList.add("hidden");
      document.body.style.overflow = "";
      menuOpen = false;
      menuButton?.setAttribute("aria-expanded", "false");
      menuButton?.setAttribute("aria-label", isEn() ? "Open navigation menu" : "Buka menu navigasi");
      navbar?.classList.remove("menu-open");
      if (menuIcon) menuIcon.className = "fa fa-bars h-6 w-6 transition-all duration-300";
    };

    const toggleMenu = () => {
      if (menuOpen) closeMenu();
      else {
        menuOpen = true;
        openMenu();
      }
    };

    const onMenuBackdrop = (event: MouseEvent) => {
      if (event.target === mobileMenu) closeMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && mobileMenu && !mobileMenu.classList.contains("hidden")) closeMenu();
    };
    const onLinkClick = () => closeMenu();

    menuButton?.addEventListener("click", toggleMenu);
    mobileMenu?.addEventListener("click", onMenuBackdrop);
    document.addEventListener("keydown", onKeyDown);
    const menuLinks = mobileMenu?.querySelectorAll("a");
    menuLinks?.forEach((link) => link.addEventListener("click", onLinkClick));

    // Fallback for browsers without scroll-driven animations
    let onScroll: (() => void) | undefined;
    if (typeof CSS !== "undefined" && !CSS.supports("animation-timeline: scroll()")) {
      onScroll = () => {
        if (window.scrollY > 0) navbar?.classList.add("scrolled");
        else navbar?.classList.remove("scrolled");
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }

    return () => {
      document.body.style.overflow = "";
      menuButton?.removeEventListener("click", toggleMenu);
      mobileMenu?.removeEventListener("click", onMenuBackdrop);
      document.removeEventListener("keydown", onKeyDown);
      menuLinks?.forEach((link) => link.removeEventListener("click", onLinkClick));
      if (onScroll) window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Internal links use Next's client-side router.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const target = event.target as Element | null;
      const anchor = target?.closest("a");
      if (!anchor || !root.contains(anchor)) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href");
      if (!href || !href.startsWith("/")) return;
      event.preventDefault();
      router.push(href);
    };
    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, [router]);

  // Hero particle wordmark.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return initHeroParticles(root);
  }, []);

  // Kodular-style motion layer: scroll reveals, illustration tilt, hero drift.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return initLandingMotion(root);
  }, []);

  // Interactive 3D preview for the Game 2D & 3D capability (lazy Three.js).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return initGameStage(root);
  }, []);

  // Ecosystem radar illustration (lazy Chart.js), re-created per language.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const labelsId = ["Blok Visual", "Kode Teks", "Asisten AI", "Aplikasi", "Game 2D", "Game 3D"];
    const labels = locale === "en" ? labelsId.map((label) => EN[label] ?? label) : labelsId;
    const ariaId = "Grafik radar ilustrasi enam kemampuan IDEAVEN";
    const ariaLabel = locale === "en" ? (EN_ATTRS[ariaId] ?? ariaId) : ariaId;
    return initEcosystemChart(root, { labels, ariaLabel });
  }, [locale]);

  return <div ref={rootRef} className="ideaven-landing" dangerouslySetInnerHTML={{ __html: LANDING_HTML }} />;
}
