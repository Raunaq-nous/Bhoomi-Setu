"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React, { useRef } from "react";
import { useLocale, useTranslation } from "@/components/locale-context";
import { redesignI18n } from "@/lib/i18n";
import { shellI18n, type CaseQuestionKey } from "@/lib/shell-i18n";

const defaultCaseId = "demo-family-001";
export const THEME_STORAGE_KEY = "bs-theme";

type CaseNavigationKey =
  | "dashboard"
  | "documents"
  | "family"
  | "verification"
  | "survey"
  | "parcel"
  | "official"
  | "earth"
  | "action"
  | "timeline";
type CaseNavigationLink = { key: CaseNavigationKey; href: string };

export const caseNavigationSections = (
  caseId: string
): { primary: CaseNavigationLink[]; context: CaseNavigationLink[] } => ({
  primary: [
    { key: "dashboard", href: `/cases/${caseId}` },
    { key: "documents", href: `/cases/${caseId}/documents` },
    { key: "verification", href: `/cases/${caseId}/verification` },
    { key: "survey", href: `/cases/${caseId}/survey-record` },
    { key: "action", href: `/cases/${caseId}/next-action` },
  ],
  context: [
    { key: "family", href: `/cases/${caseId}/family` },
    { key: "parcel", href: `/cases/${caseId}/parcel-intelligence` },
    { key: "official", href: `/cases/${caseId}/official-records` },
    { key: "earth", href: `/cases/${caseId}/earth-observation` },
    { key: "timeline", href: `/cases/${caseId}/timeline` },
  ],
});

/** The four questions a case answers, in the order a person would ask them. */
const questionGroups: CaseNavigationKey[][] = [
  ["dashboard", "timeline"],
  ["documents", "survey", "official", "family"],
  ["verification", "parcel", "earth"],
  ["action"],
];

/** Two see-through sheets, laid so that they overlap. */
function Mark() {
  return (
    <svg className="mark" viewBox="0 0 32 28" aria-hidden="true">
      <path className="mark-a" d="M2 8 L18 3 L21 20 L6 24 Z" />
      <path className="mark-b" d="M11 6 L28 5 L30 22 L13 25 Z" />
      <path className="mark-v" d="M11.4 6 L18.4 5.6 L21 20 L12.7 22.2 Z" />
    </svg>
  );
}

function ThemeToggle() {
  const { locale } = useLocale();
  const toggle = () => {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {}
  };
  return (
    <button type="button" className="chip icon" id="theme" onClick={toggle} aria-label={shellI18n[locale].theme}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M12 3.8a8.2 8.2 0 0 1 0 16.4Z" fill="currentColor" />
      </svg>
    </button>
  );
}

export function TopBar() {
  const pathname = usePathname();
  const { locale, setLocale } = useLocale();
  const r = redesignI18n[locale] || redesignI18n.en;
  const isHome = pathname === "/";

  return (
    <header className="bar">
      <Link className="brand" href="/" aria-label="BhoomiSetu home">
        <Mark />
        <span>BhoomiSetu</span>
      </Link>
      {!isHome && (
        <Link className="chip icon" href="/" id="back" aria-label={r.back}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 12H5m6-6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          <span className="back-t">{r.back}</span>
        </Link>
      )}
      <p className="notice">{r.notice}</p>
      <button type="button" className="chip" id="lang" onClick={() => setLocale(locale === "en" ? "hi" : "en")}>
        {locale === "hi" ? "English" : "हिंदी"}
      </button>
      <ThemeToggle />
      <Link className="cta bar-cta" href={`/cases/${defaultCaseId}`}>
        {r.nav_check}
      </Link>
    </header>
  );
}

function CaseNavigationLinks({ caseId, pathname }: { caseId: string; pathname: string }) {
  const c = useTranslation();
  const { locale } = useLocale();
  const s = shellI18n[locale];
  const sections = caseNavigationSections(caseId);
  const links = new Map([...sections.primary, ...sections.context].map((link) => [link.key, link.href]));
  const packetHref = `/cases/${caseId}/review-packet`;
  const item = (href: string, label: string) => (
    <Link key={href} href={href} className={pathname === href ? "active" : ""} aria-current={pathname === href ? "page" : undefined}>
      {label}
    </Link>
  );
  return (
    <ol className="steps">
      {questionGroups.map((keys, index) => {
        const here = keys.some((key) => links.get(key) === pathname) || (index === 3 && pathname === packetHref);
        return (
          <li key={keys[0]} className={here ? "here" : ""}>
            <p>
              <i aria-hidden="true">{index + 1}</i>
              {s.groups[index]}
            </p>
            <div>
              {keys.map((key) => item(links.get(key)!, c.nav[key]))}
              {index === 3 && item(packetHref, s.packet)}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** The case menu: down the left on a wide screen, folded into one button on a phone. */
export function CaseNavigation({ caseId }: { caseId: string }) {
  const pathname = usePathname();
  const c = useTranslation();
  const { locale } = useLocale();
  const s = shellI18n[locale];
  const menu = useRef<HTMLDetailsElement>(null);

  // The open menu pushes the page down, so close it and start the next page from its top.
  const leaveMenu = (event: React.MouseEvent) => {
    if (!(event.target as HTMLElement).closest("a")) return;
    if (menu.current) menu.current.open = false;
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const all = [...caseNavigationSections(caseId).primary, ...caseNavigationSections(caseId).context];
  const current = all.find((link) => link.href === pathname);

  return (
    <>
      <nav className="case-nav" aria-label={c.labels.caseNav}>
        <CaseNavigationLinks caseId={caseId} pathname={pathname} />
      </nav>
      <details className="case-menu" ref={menu}>
        <summary>
          <span>{current ? c.nav[current.key] : s.packet}</span>
          <b>{s.menu}</b>
        </summary>
        <nav aria-label={c.labels.caseNav} onClick={leaveMenu}>
          <CaseNavigationLinks caseId={caseId} pathname={pathname} />
        </nav>
      </details>
    </>
  );
}

export function SiteFooter() {
  const { locale } = useLocale();
  const r = redesignI18n[locale] || redesignI18n.en;
  return <footer className="bhoomi-footer">{r.foot}</footer>;
}

/** The page asks its question first; the page's own name and note sit just under it. */
export function CaseHeader({ title, subtitle }: { title: string; subtitle: string }) {
  const { locale } = useLocale();
  const segment = usePathname().split("/")[3] ?? "";
  const question = shellI18n[locale].questions[segment as CaseQuestionKey];
  return (
    <header className="case-header">
      <h1>{question ?? title}</h1>
      <p>
        {question && <strong>{title}</strong>}
        <span>{subtitle}</span>
      </p>
    </header>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { locale } = useLocale();
  const c = useTranslation();
  const r = redesignI18n[locale] || redesignI18n.en;
  const caseId = usePathname().match(/^\/cases\/([^/]+)/)?.[1];

  return (
    <div className="app">
      <a className="skip" href="#main">{c.labels.skip}</a>
      <TopBar />
      <p className="notice notice-m">{r.notice}</p>
      <div className={caseId ? "with-nav" : "no-nav"}>
        {caseId && <CaseNavigation caseId={decodeURIComponent(caseId)} />}
        <div className="page">{children}</div>
      </div>
      <SiteFooter />
    </div>
  );
}
