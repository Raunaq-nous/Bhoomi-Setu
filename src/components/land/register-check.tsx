"use client";

import { useState, type FormEvent } from "react";
import type { LandPack, LandParcel } from "@/land/pack";
import type { LandCopy } from "@/land/copy";
import { formatDismil } from "@/land/measure";

const REGISTER = "https://emutation.bihar.gov.in/biharBhumireport/ViewJamabandi.aspx";
const MUTATIONS = "https://emutation.bihar.gov.in/biharBhumireport/MutationStatusNew.aspx";

/** Notes what a person saw in the government register. The register asks its visitor for a code, so the person opens it and the app only keeps the answer. */
export function RegisterCheck({ pack, parcel, today, t, onChange }: { pack: LandPack; parcel: LandParcel; today: string; t: LandCopy; onChange: (pack: LandPack) => void }) {
  const [holder, setHolder] = useState("");
  const [jamabandi, setJamabandi] = useState("");
  const [dismil, setDismil] = useState("");
  const [note, setNote] = useState("");
  const words = t.register;
  const area = Number(dismil);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!holder.trim()) return;
    const entry = { date: today, holder: holder.trim(), ...(jamabandi.trim() ? { jamabandi: jamabandi.trim() } : {}), ...(area > 0 ? { dismil: area } : {}), ...(note.trim() ? { note: note.trim() } : {}) };
    onChange({ ...pack, parcels: pack.parcels.map((item) => (item.id === parcel.id ? { ...item, register: [...(item.register ?? []), entry] } : item)) });
    setHolder(""); setJamabandi(""); setDismil(""); setNote("");
  };
  return (
    <section className="land-section">
      <h3>{words.title}</h3>
      {parcel.register?.length
        ? <ul>{parcel.register.map((item, index) => <li key={index}>{item.date}: <b>{item.holder}</b>{[item.jamabandi && `${words.jamabandi} ${item.jamabandi}`, item.dismil && `${formatDismil(item.dismil)} ${t.dismil}`, item.note].filter(Boolean).map((part) => `, ${part}`)}</li>)}</ul>
        : <p className="land-muted">{words.none}</p>}
      <p className="land-muted">{words.how(parcel.plot)}</p>
      <div className="land-actions">
        <a className="chip" href={REGISTER} target="_blank" rel="noreferrer">{words.open}</a>
        <a className="chip" href={MUTATIONS} target="_blank" rel="noreferrer">{words.mutations}</a>
      </div>
      <form className="land-form" onSubmit={save}>
        <label>{words.holder}<input value={holder} onChange={(event) => setHolder(event.target.value)} required /></label>
        <label>{words.jamabandi}<input value={jamabandi} onChange={(event) => setJamabandi(event.target.value)} /></label>
        <label>{words.dismil}<input inputMode="decimal" value={dismil} onChange={(event) => setDismil(event.target.value)} /></label>
        <label>{words.note}<input value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <button type="submit" className="cta">{words.save}</button>
      </form>
    </section>
  );
}
