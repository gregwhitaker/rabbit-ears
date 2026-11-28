import {useEffect, useRef, useState, type FormEvent} from "react";
import type {Station} from "./catalog";

export interface YouTubeImportProps {
  add: (link: string, signal: AbortSignal, key?: string) => Promise<Station>;
  localKey?: string;
  select: (station: Station) => void;
  back: () => void;
}

export function YouTubeImport({add, localKey, select, back}: YouTubeImportProps) {
  const [link, setLink] = useState("");
  const [key, setKey] = useState(localKey ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | undefined>(undefined);
  const onAdded = useRef(select);
  onAdded.current = select;
  useEffect(() => () => request.current?.abort(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const station = await add(link, controller.signal, key);
      if (!controller.signal.aborted) onAdded.current(station);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof DOMException
        ? "Could not save this station in browser storage." : err instanceof Error ? err.message : "Could not import this lineup.");
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <form className="youtube-import" onSubmit={submit} aria-busy={busy}>
    <label>Channel or playlist<input autoFocus required type="text" placeholder="@handle or YouTube link"
      autoCapitalize="none" spellCheck={false} value={link} onChange={e => setLink(e.target.value)}/></label>
    {localKey !== undefined && <details open={!localKey || undefined}>
      <summary>YouTube API key</summary>
      <label>Local API key<input type="password" required autoComplete="off" value={key} onChange={e => setKey(e.target.value)}/></label>
      <small>Saved in this browser for imports and lineup updates. <a href="https://developers.google.com/youtube/data/getting-started"
        target="_blank" rel="noreferrer">Set up a YouTube Data API key</a></small>
    </details>}
    {error && <p role="alert" className="folder-error">{error}</p>}
    <div className="youtube-actions"><button type="button" className="menu-link" onClick={back}>Back to menu</button>
      <button type="submit" className="screen-action" disabled={busy || !link.trim()}>{busy ? "Reading lineup…" : "Add to dial"}</button></div>
    <small className="youtube-terms">YouTube stations use Google services. <a href="https://www.youtube.com/t/terms"
      target="_blank" rel="noreferrer">YouTube Terms of Service</a> · <a href="https://policies.google.com/privacy"
      target="_blank" rel="noreferrer">Google Privacy Policy</a></small>
  </form>;
}
