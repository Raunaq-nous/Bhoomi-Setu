"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CasePage } from "@/components/case-page";
import { useLocale } from "@/components/locale-context";
import { redesignI18n } from "@/lib/i18n";
import { shellI18n } from "@/lib/shell-i18n";
import { CaseMapTile } from "@/components/case-map-tile";
import { FoldedSurveyMap } from "@/components/folded-survey-map";
import { useRouter } from "next/navigation";
import type { CaseDetail } from "@/types/case";

function CaseDashboardContent({
  detail,
  caseId,
}: {
  detail: CaseDetail;
  caseId: string;
}) {
  const { locale } = useLocale();
  const r = redesignI18n[locale] || redesignI18n.en;
  const isHi = locale === "hi";
  const router = useRouter();

  // Local state for differences review and accordion
  const [reviewed, setReviewed] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const saved = localStorage.getItem("bs-reviewed");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [openDiffs, setOpenDiffs] = useState<Record<string, boolean>>({
    area: false,
    name: false,
  });

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2200);
  };

  const toggleReview = (id: string) => {
    const next = { ...reviewed, [id]: !reviewed[id] };
    setReviewed(next);
    try {
      localStorage.setItem("bs-reviewed", JSON.stringify(next));
    } catch {}
    const isNowReviewed = next[id];
    triggerToast(
      isNowReviewed
        ? isHi
          ? "देख लिया"
          : "Marked as reviewed"
        : isHi
        ? "चिह्न हटाया"
        : "Marked as not reviewed"
    );
  };

  const toggleDiffOpen = (id: "area" | "name") => {
    setOpenDiffs((cur) => ({ ...cur, [id]: !cur[id] }));
  };

  const handleReset = async () => {
    try {
      const res = await fetch("/api/demo/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId }),
      });
      if (!res.ok) throw new Error();
      setReviewed({});
      try {
        localStorage.removeItem("bs-reviewed");
      } catch {}
      triggerToast(isHi ? "डेमो केस रीसेट हुआ" : "Demo case reset");
      router.refresh();
    } catch {
      triggerToast(isHi ? "रीसेट विफल रहा" : "Reset failed");
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  const parcel = detail.landParcels[0];
  const totalReviewed = (reviewed.area ? 1 : 0) + (reviewed.name ? 1 : 0);
  const stepCount = totalReviewed === 2 ? 4 : 3;
  const diffsLeft = 2 - totalReviewed;

  const T = {
    en: {
      area: ["Area difference", "Historical vs survey"],
      name: ["Holder name", "Khatiyan vs Jamabandi"],
      todo: "To review",
      ok: "Reviewed",
      undo: "Mark as not reviewed",
    },
    hi: {
      area: ["रकबे का अंतर", "पुराना बनाम सर्वे"],
      name: ["रैयत का नाम", "खतियान बनाम जमाबंदी"],
      todo: "देखना है",
      ok: "देख लिया",
      undo: "फिर से देखना है",
    },
  }[isHi ? "hi" : "en"];

  const stepNoteText = isHi
    ? diffsLeft
      ? `${diffsLeft} अंतर देखने बाकी`
      : "अब अगला कदम चुनें"
    : diffsLeft
    ? `${diffsLeft} ${diffsLeft > 1 ? "differences" : "difference"} left to review`
    : "Ready to choose a next step";

  return (
    <section id="main" className="dash">
      {/* Toast Notification */}
      <div className={`toast ${toastMsg ? "show" : ""}`} role="status" aria-live="polite">
        {toastMsg}
      </div>

      <div className="grid" id="overview">
        {/* Case Title and Location */}
        <div className="c12 dash-head">
          <p className="ask">{shellI18n[locale].where}</p>
          <h1>{detail.case.nickname || "Demo Case 001"}</h1>
          <p className="place">
            <span>{detail.case.location.village || "Example Mauza A"}</span>
            <span>Khata {parcel?.khata || "DEMO-128"}</span>
            <span>Khesra {parcel?.khesra || "DEMO-456"}</span>
          </p>
          <nav className="jump" aria-label={shellI18n[locale].menu}>
            <a href="#differences">{r.d_h}</a>
            <a href="#evidence">{r.e_h}</a>
            <a href="#documents">{r.doc_h}</a>
          </nav>
        </div>

        {/* Area Gap Bar */}
        <div className="tile c6">
          <div className="t-h" style={{ justifyContent: "space-between" }}>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </svg>
              <span>{r.ac_h}</span>
            </span>
            <span className="t-sub">{r.ac_s}</span>
          </div>
          <div className="big" style={{ marginTop: 10 }}>
            15<small>%</small>
          </div>
          <div className="gbar" aria-label="15% on a 0 to 30% scale, threshold 5%">
            <span className="thr" style={{ left: "16.6%" }} />
            <span className="tick" style={{ left: "50%" }} />
          </div>
          <div className="gscale">
            <span>0%</span>
            <span>{r.thr}</span>
            <span>15%</span>
            <span>30%</span>
          </div>
        </div>

        {/* Khatiyan Thumb */}
        <div className="tile c3 paper-tile">
          <div className="t-h">
            Khatiyan
          </div>
          <div className="thumb" />
          <div className="flag">
            <i>!</i>
            <span>{r.fl_1}</span>
          </div>
        </div>

        {/* Jamabandi Thumb */}
        <div className="tile c3 paper-tile">
          <div className="t-h">
            Jamabandi
          </div>
          <div className="thumb j" />
          <div className="flag">
            <i>!</i>
            <span>{r.fl_2}</span>
          </div>
        </div>

        {/* Left Side: Progress, Gauges, Field Match */}
        <div
          className="c5 dash-left"
        >
          {/* Progress and Tasks */}
          <div
            className="tile wide progress-tile"
          >
            <div className="spread">
              <div className="t-h">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 4h14v16H5z" fill="currentColor" />
                </svg>
                <span>{r.prog_h}</span>
              </div>
              <div>
                <div className="big" id="stepBig">
                  {stepCount}
                  <small> / 5</small>
                </div>
                <div className="t-sub" id="stepNote">
                  {stepNoteText}
                </div>
              </div>
            </div>

            <div id="tasks">
              <button
                type="button"
                className="task"
                onClick={() => {
                  scrollToSection("differences");
                  setOpenDiffs((c) => ({ ...c, area: true }));
                }}
              >
                <div className="row">
                  <h3>{T.area[0]}</h3>
                  <span className={`pill ${reviewed.area ? "done" : ""}`}>
                    {reviewed.area ? T.ok : T.todo}
                  </span>
                </div>
                <p>{T.area[1]}</p>
              </button>

              <button
                type="button"
                className="task"
               
                onClick={() => {
                  scrollToSection("differences");
                  setOpenDiffs((c) => ({ ...c, name: true }));
                }}
              >
                <div className="row">
                  <h3>{T.name[0]}</h3>
                  <span className={`pill ${reviewed.name ? "done" : ""}`}>
                    {reviewed.name ? T.ok : T.todo}
                  </span>
                </div>
                <p>{T.name[1]}</p>
              </button>
            </div>
          </div>

          {/* Holders Gauge */}
          <div className="tile">
            <div className="t-h">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="8" r="4" fill="currentColor" />
                <path d="M4 21c0-4 4-6 8-6s8 2 8 6z" fill="currentColor" />
              </svg>
              <span>{r.hold_h}</span>
            </div>
            <div className="big">
              1<small> {r.hold_s}</small>
            </div>
            <div className="name-sheets" role="img" aria-label="1 holder recorded, names match in 1 of 2 records">
              <span>Ramesh Prasad Singh</span>
              <span>Ramesh Pd. Singh</span>
            </div>
            <div className="t-sub">
              {r.hold_p}
            </div>
          </div>

          {/* Area Gauge */}
          <div className="tile">
            <div className="t-h" style={{ justifyContent: "space-between" }}>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 18 L8 6 L16 8 L21 18 Z" fill="currentColor" />
                </svg>
                <span>{r.area_h}</span>
              </span>
            </div>
            <div className="big">
              1.02<small> {r.acres}</small>
            </div>
            <ul className="area-bars">
              <li className="is-a">
                <span>{r.lg_hist}</span>
                <b>1.20</b>
                <i style={{ width: "100%" }} />
              </li>
              <li className="is-b">
                <span>{r.lg_surv}</span>
                <b>1.02</b>
                <i style={{ width: "85%" }} />
              </li>
              <li>
                <span>{r.lg_map}</span>
                <b>1.0243</b>
                <i style={{ width: "85.4%" }} />
              </li>
            </ul>
          </div>

          {/* Field Match Bars */}
          <div className="tile wide">
            <div className="t-h" style={{ justifyContent: "space-between" }}>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 20V10M12 20V4M19 20v-7" stroke="currentColor" strokeWidth="2.5" fill="none" />
                </svg>
                <span>{r.fm_h}</span>
              </span>
              <span className="key">
                <span><i className="k-ok" />{r.agree}</span>
                <span><i className="k-bad" />{r.differ}</span>
              </span>
            </div>
            <div className="big">
              2<small> / 4 {r.fm_s}</small>
            </div>
            <div
              className="chart"
              aria-label="Area: 2 sources agree, 1 differs. Holder: 1 agrees, 1 differs. Khata: 3 agree. Khesra: 3 agree."
            >
              <div className="col">
                <span style={{ height: "62%", background: "var(--ok)" }} />
                <span style={{ height: "31%", background: "var(--look-line)" }} />
              </div>
              <div className="col">
                <span style={{ height: "31%", background: "var(--ok)" }} />
                <span style={{ height: "31%", background: "var(--look-line)" }} />
              </div>
              <div className="col">
                <span style={{ height: "93%", background: "var(--ok)" }} />
                <span style={{ height: "2%", background: "var(--look-line)" }} />
              </div>
              <div className="col">
                <span style={{ height: "93%", background: "var(--ok)" }} />
                <span style={{ height: "2%", background: "var(--look-line)" }} />
              </div>
            </div>
            <div className="chart-x">
              <span>{r.area_h}</span>
              <span>{r.holder}</span>
              <span>Khata</span>
              <span>Khesra</span>
            </div>
          </div>
        </div>

        {/* Right Side: Map Tile */}
        <CaseMapTile onGoDiff={() => scrollToSection("differences")} />
      </div>

      {/* Differences Accordion Section */}
      <div id="differences" className="panel">
        <h2>{r.d_h}</h2>
        <p className="t-sub">
          {r.d_sub}
        </p>

        {/* Diff 1: Area */}
        <div className="diff" data-id="area">
          <button
            type="button"
            aria-expanded={openDiffs.area}
            onClick={() => toggleDiffOpen("area")}
          >
            <span>
              <h3>{r.d1_h}</h3>
              <p>{r.d1_p}</p>
            </span>
            <span className={`pill ${reviewed.area ? "done" : ""}`}>
              {reviewed.area ? T.ok : T.todo}
            </span>
            <svg
              className="chev"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              aria-hidden="true"
              style={{ transform: openDiffs.area ? "rotate(180deg)" : "none" }}
            >
              <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
          <div className={`body ${openDiffs.area ? "open" : ""}`}>
            <div className="sbs">
              <div>
                <small>Historical Khatiyan-style record, row 3</small>
                <b>1.20 acre</b>
                <q>Rakba: 1 acre 20 decimal</q>
              </div>
              <div>
                <small>Survey entry, plot DEMO-456</small>
                <b>1.02 acre</b>
                <q>Area (computed): 1.02 ac</q>
              </div>
            </div>
            <p className="disc">{r.disc}</p>
            <button
              type="button"
              className={`btn2 ${reviewed.area ? "" : "lime"}`}
              onClick={() => toggleReview("area")}
            >
              {reviewed.area ? T.undo : r.mark}
            </button>
          </div>
        </div>

        {/* Diff 2: Name */}
        <div className="diff" data-id="name">
          <button
            type="button"
            aria-expanded={openDiffs.name}
            onClick={() => toggleDiffOpen("name")}
          >
            <span>
              <h3>{r.d2_h}</h3>
              <p>{r.d2_p}</p>
            </span>
            <span className={`pill ${reviewed.name ? "done" : ""}`}>
              {reviewed.name ? T.ok : T.todo}
            </span>
            <svg
              className="chev"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              aria-hidden="true"
              style={{ transform: openDiffs.name ? "rotate(180deg)" : "none" }}
            >
              <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
          <div className={`body ${openDiffs.name ? "open" : ""}`}>
            <div className="sbs">
              <div>
                <small>Historical Khatiyan-style record</small>
                <b>Ramesh Prasad Singh</b>
                <q>Raiyat: Ramesh Prasad Singh</q>
              </div>
              <div>
                <small>Current Jamabandi-like record</small>
                <b>Ramesh Pd. Singh</b>
                <q>Name: Ramesh Pd. Singh</q>
              </div>
            </div>
            <p className="disc">{r.disc2}</p>
            <button
              type="button"
              className={`btn2 ${reviewed.name ? "" : "lime"}`}
              onClick={() => toggleReview("name")}
            >
              {reviewed.name ? T.undo : r.mark}
            </button>
          </div>
        </div>
      </div>

      {/* Evidence and Context: Folded Survey Map */}
      <FoldedSurveyMap
        onToast={triggerToast}
        onGoDifferences={() => scrollToSection("differences")}
      />

      {/* Seeded Records Panel */}
      <div id="documents" className="panel">
        <h2>{r.doc_h}</h2>
        <p className="t-sub">
          {r.doc_sub}
        </p>
        <div className="grid">
          <div className="tile c4 doc">
            <span className="ic">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M6 3h9l4 4v14H6z M8 11h8 M8 15h8"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
              </svg>
            </span>
            <span>
              <b>Khatiyan-style record</b>
              <small>
                <span>{r.extracted}</span>: 6
              </small>
            </span>
            <Link
              className="pill go"
              href={`/cases/${caseId}/documents`}
             
            >
              {r.inspect}
            </Link>
          </div>

          <div className="tile c4 doc">
            <span className="ic">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M6 3h9l4 4v14H6z M8 11h8 M8 15h8"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
              </svg>
            </span>
            <span>
              <b>Jamabandi-like record</b>
              <small>
                <span>{r.extracted}</span>: 5
              </small>
            </span>
            <Link
              className="pill go"
              href={`/cases/${caseId}/documents`}
             
            >
              {r.inspect}
            </Link>
          </div>

          <div className="tile c4 doc">
            <span className="ic">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
              </svg>
            </span>
            <span>
              <b>Survey entry and map</b>
              <small>
                <span>{r.extracted}</span>: 4
              </small>
            </span>
            <Link
              className="pill go"
              href={`/cases/${caseId}/documents`}
             
            >
              {r.inspect}
            </Link>
          </div>
        </div>

        <p style={{ marginTop: 14 }}>
          <button
            type="button"
            className="btn2"
            id="reset"
            onClick={handleReset}
          >
            {r.reset}
          </button>
        </p>
      </div>

      {/* Case Explorer Subpage Links */}
      <div className="panel">
        <h2>
          {isHi ? "केस से जुड़े विस्तृत पृष्ठ" : "Detailed Case Explorer"}
        </h2>
        <p className="t-sub">
          {isHi
            ? "प्रोटोटाइप के सभी दस्तावेज़, वंशावली, सत्यापन और उपग्रह अवलोकन यहाँ देखें:"
            : "Explore deep parcel intelligence, family tree, satellite change detection, and verification:"}
        </p>
        <div className="explore">
          <Link className="chip" href={`/cases/${caseId}/documents`}>
            {isHi ? "दस्तावेज़" : "Documents"}
          </Link>
          <Link className="chip" href={`/cases/${caseId}/verification`}>
            {isHi ? "सत्यापन" : "Verification"}
          </Link>
          <Link className="chip" href={`/cases/${caseId}/survey-record`}>
            {isHi ? "सर्वे रिकॉर्ड" : "Survey Record"}
          </Link>
          <Link className="chip" href={`/cases/${caseId}/parcel-intelligence`}>
            {isHi ? "प्लॉट इंटेलिजेंस" : "Parcel Intelligence"}
          </Link>
          <Link className="chip" href={`/cases/${caseId}/official-records`}>
            {isHi ? "आधिकारिक रिकॉर्ड" : "Official Records"}
          </Link>
          <Link className="chip" href={`/cases/${caseId}/earth-observation`}>
            {isHi ? "उपग्रह अवलोकन" : "Earth Observation"}
          </Link>
          <Link className="chip" href={`/cases/${caseId}/family`}>
            {isHi ? "वंशावली" : "Family Tree"}
          </Link>
          <Link className="chip" href={`/cases/${caseId}/timeline`}>
            {isHi ? "समयरेखा" : "Timeline"}
          </Link>
          <Link className="chip" href={`/cases/${caseId}/next-action`}>
            {isHi ? "अगला कदम" : "Next Action"}
          </Link>
          <Link className="chip" href={`/cases/${caseId}/review-packet`}>
            {isHi ? "रिव्यू पैकेट" : "Review Packet"}
          </Link>
        </div>
      </div>
    </section>
  );
}

export default function CaseDashboardPage() {
  return (
    <CasePage>
      {(detail, caseId) => <CaseDashboardContent detail={detail} caseId={caseId} />}
    </CasePage>
  );
}
