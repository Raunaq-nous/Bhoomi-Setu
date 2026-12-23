"use client";

import { useState } from "react";
import { useLocale } from "@/components/locale-context";
import { VillageBackground } from "@/components/village-background";
import { redesignI18n } from "@/lib/i18n";
import { shellI18n } from "@/lib/shell-i18n";

const HISTORICAL = "M168 150 L408 110 L476 300 L458 418 L232 452 L150 300 Z";
const SURVEY = "M196 180 L390 148 L446 300 L430 396 L246 422 L180 300 Z";

/** The painted village with the two records laid over it as see-through sheets. */
export function TwoSheets({ laid }: { laid: boolean }) {
  const { locale } = useLocale();
  const r = redesignI18n[locale] || redesignI18n.en;
  const s = shellI18n[locale];
  const [apart, setApart] = useState(false);
  const together = laid && !apart;

  return (
    <figure className={`two-sheets ${together ? "together" : ""}`}>
      <div className="two-sheets-view">
        <VillageBackground />
        <svg className="two-sheets-ink" viewBox="0 0 640 560" role="img" aria-label={s.sheets}>
          <g className="ts-a">
            <path className="ts-paper" d="M40 52 L520 24 L548 498 L66 524 Z" />
            <path className="ts-plot" d={HISTORICAL} />
            <text x="66" y="92">{r.lg_hist}</text>
            <text className="ts-n" x="66" y="122">1.20 ac</text>
          </g>
          <g className="ts-b">
            <path className="ts-paper" d="M112 40 L596 62 L578 536 L96 512 Z" />
            <path className="ts-plot" d={SURVEY} />
            <text x="566" y="462" textAnchor="end">{r.lg_surv}</text>
            <text className="ts-n" x="566" y="492" textAnchor="end">1.02 ac</text>
          </g>
          <text className="ts-id" x="313" y="292" textAnchor="middle">DEMO-456</text>
        </svg>
      </div>
      <figcaption>
        <span><i aria-hidden="true" />{s.agreeHere}</span>
        <button type="button" className="btn2" onClick={() => setApart((value) => !value)}>
          {apart ? s.together : s.apart}
        </button>
      </figcaption>
    </figure>
  );
}
