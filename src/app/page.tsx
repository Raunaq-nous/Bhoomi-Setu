"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { TwoSheets } from "@/components/two-sheets";
import { useLocale } from "@/components/locale-context";
import { redesignI18n } from "@/lib/i18n";

export default function Home() {
  const { locale } = useLocale();
  const r = redesignI18n[locale] || redesignI18n.en;
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const reduce =
      typeof window !== "undefined" &&
      !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const timer = setTimeout(() => {
      setRevealed(true);
    }, reduce ? 0 : 500);

    return () => {
      clearTimeout(timer);
    };
  }, []);

  return (
    <section id="main" className="home">
      <div className="grid">
        <div className="c12 hero">
          <div className="hero-panel">
            <h1>{r.hero_h}</h1>
            <p>{r.hero_p}</p>
            <div className="ctas">
              <Link className="cta" href="/cases/demo-family-001">
                {r.cta_demo}
              </Link>
              <Link className="chip" id="newcase" href="/create-case">
                {r.cta_new}
              </Link>
            </div>
            <p className="fine">{r.hero_fine}</p>
          </div>
          <TwoSheets laid={revealed} />
        </div>

        <div className="c4 plain-col">
          <h2>{r.does_h}</h2>
          <ul className="list">
            <li>{r.does_1}</li>
            <li>{r.does_2}</li>
            <li>{r.does_3}</li>
          </ul>
        </div>

        <div className="c4 plain-col">
          <h2>{r.dont_h}</h2>
          <ul className="list no">
            <li>{r.dont_1}</li>
            <li>{r.dont_2}</li>
            <li>{r.dont_3}</li>
          </ul>
        </div>

        <div className="c4 plain-col">
          <h2>{r.for_h}</h2>
          <p className="for">
            {r.for_p}
          </p>
        </div>

        <Link
          className="c3 walk"
          href="/cases/demo-family-001"
        >
          <div className="step-n">1</div>
          <h3>{r.s1_h}</h3>
          <p className="t-sub">{r.s1_p}</p>
        </Link>

        <Link
          className="c3 walk"
          href="/cases/demo-family-001/documents"
        >
          <div className="step-n">2</div>
          <h3>{r.s2_h}</h3>
          <p className="t-sub">{r.s2_p}</p>
        </Link>

        <Link
          className="c3 walk"
          href="/cases/demo-family-001#differences"
        >
          <div className="step-n">3</div>
          <h3>{r.s3_h}</h3>
          <p className="t-sub">{r.s3_p}</p>
        </Link>

        <Link
          className="c3 walk"
          href="/cases/demo-family-001/next-action"
        >
          <div className="step-n">4</div>
          <h3>{r.s4_h}</h3>
          <p className="t-sub">{r.s4_p}</p>
        </Link>
      </div>
    </section>
  );
}
