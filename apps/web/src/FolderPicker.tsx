import {useCallback, useEffect, useRef, useState} from "react";
import {ArrowUp, ChevronRight, Folder, X} from "lucide-react";
import type {FolderListing} from "../shared/localFolder";
import {listFolders} from "./disk";

interface Props {
  initialPath?: string;
  select: (path: string) => void;
  close: () => void;
}

export function FolderPicker({initialPath, select, close}: Props) {
  const [listing, setListing] = useState<FolderListing>();
  const [path, setPath] = useState(initialPath ?? "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const job = useRef<AbortController | undefined>(undefined);
  const closeButton = useRef<HTMLButtonElement>(null);
  const navigate = useCallback(async (next?: string) => {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    setLoading(true);
    setError("");
    try {
      const result = await listFolders(next, controller.signal);
      if (!controller.signal.aborted) { setListing(result); setPath(result.path); }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "This folder could not be opened.");
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    closeButton.current?.focus();
    void navigate(initialPath);
    return () => job.current?.abort();
  }, [initialPath, navigate]);

  return <section role="dialog" aria-label="Choose a folder" className="screen-menu folder-picker">
    <div className="menu-head"><h1>Choose a folder</h1>
      <button aria-label="Close folder chooser" ref={closeButton} onClick={close}><X size={19}/></button></div>
    <form className="folder-path" onSubmit={e => {e.preventDefault(); void navigate(path || undefined);}}>
      <label><span>Folder path</span><input value={path} spellCheck={false} autoComplete="off"
        onChange={e => setPath(e.target.value)} placeholder="Enter a folder path"/></label>
      <button type="submit">Go</button>
    </form>
    {error && <p className="folder-error" role="alert">{error}</p>}
    <div className="folder-list" aria-busy={loading}>
      {loading ? <p>Reading folders…</p> : <>
        {listing?.parent && <button onClick={() => void navigate(listing.parent!)}><ArrowUp/>Parent folder</button>}
        {listing?.folders.map(item => <button key={item.path} onClick={() => void navigate(item.path)}>
          <Folder/><span>{item.name}</span><ChevronRight/></button>)}
        {listing && listing.folders.length === 0 && <p>No subfolders.</p>}
      </>}
    </div>
    <div className="folder-actions"><button disabled={loading || !path.trim()} onClick={() => select(path)}>Use this folder</button></div>
  </section>;
}
