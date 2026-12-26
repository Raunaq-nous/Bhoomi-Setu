"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { driveToken, forgetDrive, openDrive, SignedOut, type DriveState } from "@/land/drive";
import { fetchPaper, syncOnce, UnreadableDrive } from "@/land/sync";
import { deviceShelf, forgetMatch, storeDocument } from "@/land/storage";
import type { LandCopy } from "@/land/copy";

/** Waits this long after a change, so that typing or drawing does not send every step. */
const PAUSE = 4_000;
export type DriveSync = { state: DriveState | "checking"; account: string; note: string; busy: boolean; revision: number; matched: number; change: () => void; now: () => void; disconnect: () => Promise<void>; fetchPaper: (id: string) => Promise<Blob | undefined> };

/** Keeps this device and the person's own Drive the same while the page is open. */
export function useDriveSync(t: LandCopy, onPack: () => void): DriveSync {
  const [state, setState] = useState<DriveState | "checking">("checking");
  const [account, setAccount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [matched, setMatched] = useState(0);
  const running = useRef(false);
  const waiting = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ t, onPack });
  useEffect(() => { latest.current = { t, onPack }; });

  const now = useCallback(async () => {
    if (running.current) { waiting.current = true; return; }
    running.current = true;
    clearTimeout(timer.current);
    try {
      const { state: found } = await driveToken();
      setState(found);
      if (found !== "connected") return;
      setBusy(true);
      setNote("");
      const drive = openDrive();
      void drive.account().then(setAccount).catch(() => undefined);
      for (let round = 0; round < 5; round += 1) {
        waiting.current = false;
        const result = await syncOnce(drive, deviceShelf, (done, total) => setNote(`${latest.current.t.driveSending} ${done}/${total}`));
        if (result.pack) latest.current.onPack();
        if (result.papers) setRevision((old) => old + 1);
        if (!result.again && !waiting.current) break;
      }
      setMatched(Date.now());
      setNote("");
    } catch (error) {
      if (error instanceof SignedOut) setState("signed-out");
      setNote(error instanceof UnreadableDrive ? latest.current.t.driveUnreadable : error instanceof SignedOut ? latest.current.t.driveEnded : `${latest.current.t.driveFailed} ${error instanceof Error && !(error instanceof TypeError) ? error.message : ""}`.trim());
      setState((old) => (old === "checking" ? "signed-out" : old));
    } finally {
      setBusy(false);
      running.current = false;
    }
  }, []);

  useEffect(() => {
    const answer = new URLSearchParams(window.location.search).get("drive");
    if (answer) window.history.replaceState(null, "", window.location.pathname);
    // The account may be a different one now, so nothing counts as matched yet.
    void (answer === "connected" ? forgetMatch().catch(() => undefined) : Promise.resolve()).then(now).then(() => {
      if (answer === "failed") setNote(latest.current.t.driveNotConnected);
      if (answer === "denied") setNote(latest.current.t.driveDenied);
    });
    const back = () => { if (!document.hidden) void now(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("online", back); clearTimeout(timer.current); };
  }, [now]);

  const change = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(() => void now(), PAUSE); }, [now]);
  const disconnect = useCallback(async () => { clearTimeout(timer.current); await forgetDrive().catch(() => undefined); setState((old) => (old === "off" ? old : "signed-out")); setAccount(""); setNote(""); }, []);
  const fetchKept = useCallback(async (id: string) => {
    if ((await driveToken()).state !== "connected") return undefined;
    const file = await fetchPaper(openDrive(), id);
    const entry = file && (await deviceShelf.documents()).find((item) => item.id === id);
    if (!file || !entry) return file;
    const typed = new Blob([file], { type: entry.type });
    // Kept for next time. A full device can still show it now.
    await storeDocument({ entry, file: typed }).catch(() => undefined);
    return typed;
  }, []);
  return { state, account, note, busy, revision, matched, change, now, disconnect, fetchPaper: fetchKept };
}

export function DriveBar({ sync, t, locale }: { sync: DriveSync; t: LandCopy; locale: string }) {
  if (sync.state === "checking") return null;
  return (
    <div className="land-drive" role="status">
      {sync.state === "off" && <p className="land-muted">{t.driveOff}</p>}
      {sync.state === "signed-out" && <><p>{t.driveOffer}</p><a className="cta" href="/api/drive/connect">{t.driveConnect}</a></>}
      {sync.state === "connected" && (
        <><p><b>{sync.busy ? t.driveBusy : sync.matched ? `${t.driveMatched} ${new Date(sync.matched).toLocaleTimeString(locale === "hi" ? "hi-IN" : "en-IN", { hour: "2-digit", minute: "2-digit" })}` : t.driveWaiting}</b>{sync.account && <> · {sync.account}</>}</p>
          <button type="button" className="chip" disabled={sync.busy} onClick={sync.now}>{t.driveNow}</button>
          <button type="button" className="chip" disabled={sync.busy} onClick={() => void sync.disconnect()}>{t.driveDisconnect}</button></>
      )}
      {sync.note && <p>{sync.note}</p>}
    </div>
  );
}
