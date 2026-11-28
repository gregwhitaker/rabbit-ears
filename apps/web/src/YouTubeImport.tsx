import {useEffect, useRef, useState, type FormEvent} from "react";
import {Plus} from "lucide-react";
import type {Station} from "./catalog";
import type {ImportProgress} from "./youtubePlaylist";

export interface YouTubeImportProps {
  add: (link: string, signal: AbortSignal, progress?: ImportProgress) => Promise<Station>;
  select: (station: Station) => void;
  back: () => void;
}

export function YouTubeImport({add, select, back}: YouTubeImportProps) {
  const [link, setLink] = useState("");
  const [progress, setProgress] = useState("");
  const busy = Boolean(progress);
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
    setProgress("Reading lineup…");
    setError("");
    try {
      const station = await add(link, controller.signal, (done, total) => setProgress(`Reading ${done} of ${total} videos…`));
      if (!controller.signal.aborted) onAdded.current(station);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof DOMException
        ? "Could not save this station in browser storage." : err instanceof Error ? err.message : "Could not import this lineup.");
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setProgress("");
    }
  }

  return <form className="youtube-import" onSubmit={submit} aria-busy={busy}>
    <label className="menu-field">Channel or playlist<input className="menu-input" autoFocus required type="text" placeholder="@handle or YouTube link"
      autoCapitalize="none" spellCheck={false} value={link} onChange={e => setLink(e.target.value)}/></label>
    {error && <p role="alert" className="menu-error">{error}</p>}
    <div className="menu-form-actions">{busy && <button type="button" className="menu-button" onClick={back}>Cancel</button>}
      <button type="submit" className="menu-button primary" disabled={busy || !link.trim()}>
        {!busy && <Plus aria-hidden="true"/>}{progress || "Add to dial"}</button></div>
    <small className="youtube-terms">Channel handles use rss2json to find the public feed. Videos play on YouTube.
      <span><a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms of Service</a> · <a href="https://policies.google.com/privacy"
      target="_blank" rel="noreferrer">Google Privacy Policy</a></span></small>
  </form>;
}
