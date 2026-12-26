"use client";

import { useState, type ChangeEvent } from "react";
import type { LandPack, Position } from "@/land/pack";
import type { LandDocument } from "@/land/documents";
import { photosOf } from "@/land/photos";
import type { LandCopy } from "@/land/copy";
import { Report, usePapers } from "@/components/land/papers";

function PhotoButton({ label, camera, className, parcelId }: { label: string; camera?: boolean; className: string; parcelId?: string }) {
  const { addPhotos, busy } = usePapers();
  const choose = (event: ChangeEvent<HTMLInputElement>) => { const files = [...(event.target.files ?? [])]; event.target.value = ""; void addPhotos(files, parcelId, camera); };
  return <label className={`${className} land-file`} aria-disabled={Boolean(busy)}>{label}<input type="file" accept="image/*" multiple={!camera} {...(camera ? { capture: "environment" as const } : {})} disabled={Boolean(busy)} onChange={choose} /></label>;
}

function Photo({ item, pack, t, placing, onPlace, onShow }: { item: LandDocument; pack: LandPack; t: LandCopy; placing: boolean; onPlace: (id: string) => void; onShow: (position: Position) => void }) {
  const { open, change, remove } = usePapers();
  const [note, setNote] = useState(item.photo!.note ?? "");
  const photo = item.photo!;
  const where = !photo.position ? t.photoNowhere : photo.placedBy === "phone" ? `${t.photoPhone} ${Math.round(photo.accuracy ?? 0)} ${t.metres}` : photo.placedBy === "hand" ? t.photoHand : t.photoOwn;
  const save = () => { if (note.trim() !== (photo.note ?? "")) change({ ...item, photo: { ...photo, note: note.trim() || undefined } }); };
  return (
    <li>
      {/* eslint-disable-next-line @next/next/no-img-element -- a small picture made and kept in this browser */}
      <button type="button" className="land-photo" aria-label={`${t.photoOpen}: ${item.name}`} onClick={() => open(item)}>{photo.thumb ? <img src={photo.thumb} alt="" /> : <span>{item.name}</span>}</button>
      <small><b>{photo.takenOn ?? `${t.photoAdded} ${item.addedOn}`}</b><br />{where}</small>
      <select aria-label={`${t.belongsTo} ${item.name}`} value={item.parcelIds[0] ?? ""} onChange={(event) => change({ ...item, parcelIds: event.target.value ? [event.target.value] : [] })}>
        <option value="">{t.belongsTo}</option>
        {pack.parcels.map((parcel) => <option key={parcel.id} value={parcel.id}>{pack.places.find((place) => place.id === parcel.placeId)?.name} {parcel.plot}</option>)}
      </select>
      <input value={note} placeholder={t.photoNote} aria-label={`${t.photoNote}: ${item.name}`} onChange={(event) => setNote(event.target.value)} onBlur={save} />
      <div className="land-actions">
        {photo.position && <button type="button" className="chip" onClick={() => onShow(photo.position!)}>{t.photoShow}</button>}
        <button type="button" className="chip" aria-pressed={placing} onClick={() => onPlace(placing ? "" : item.id)}>{photo.position ? t.photoMove : t.photoPlace}</button>
        <button type="button" className="chip" aria-label={`${t.delete}: ${item.name}`} onClick={() => remove(item)}>{t.delete}</button>
      </div>
    </li>
  );
}

/** Photos taken on the land. Without a plot it lists all of them, including those not tied to a plot yet. */
export function SitePhotos({ pack, parcelId, t, placingId, onPlace, onShow }: { pack: LandPack; parcelId?: string; t: LandCopy; placingId: string; onPlace: (id: string) => void; onShow: (position: Position) => void }) {
  const { documents } = usePapers();
  const photos = photosOf(documents, parcelId);
  return (
    <section className="land-section">
      <h3>{t.photos}{photos.length > 0 && ` (${photos.length})`}</h3>
      <p className="land-muted">{t.photoHelp}</p>
      <div className="land-actions"><PhotoButton camera label={t.photoTake} className="cta" parcelId={parcelId} /><PhotoButton label={t.photoChoose} className="chip" parcelId={parcelId} /></div>
      <Report />
      {photos.length > 0 && <ul className="land-photos">{photos.map((item) => <Photo key={`${item.id}/${item.photo!.note ?? ""}`} item={item} pack={pack} t={t} placing={placingId === item.id} onPlace={onPlace} onShow={onShow} />)}</ul>}
    </section>
  );
}
