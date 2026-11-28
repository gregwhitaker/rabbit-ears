import {useCallback, useEffect, useRef, useState} from "react";
import {ArrowUp, Check, ChevronRight, Folder, FolderOpen} from "lucide-react";
import type {FolderListing} from "../shared/localFolder";
import {listFolders} from "./disk";
import {MenuScreen} from "./MenuScreen";

interface Props {
  initialPath?: string;
  select: (path: string) => void;
  close: () => void;
}

export function BrowserFolderPicker({choose, close, error}: {choose: () => void; close: () => void; error: string}) {
  return <MenuScreen title="Choose a folder" icon={FolderOpen} close={close} closeLabel="Close folder chooser" bodyClass="folder-picker">
    {error && <p className="menu-error" role="alert">{error}</p>}
    <p>Choose a folder of videos from this device. Choose it again after a reload or to pick up new files.</p>
    <div className="menu-form-actions"><button className="menu-button primary" onClick={choose}><FolderOpen/>Choose video folder</button></div>
  </MenuScreen>;
}

export function FolderPicker({initialPath, select, close}: Props) {
  const [listing, setListing] = useState<FolderListing>();
  const [path, setPath] = useState(initialPath ?? "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const job = useRef<AbortController | undefined>(undefined);
  const pathEdited = useRef(false);
  const navigate = useCallback(async (next?: string) => {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    pathEdited.current = false;
    setLoading(true);
    setError("");
    try {
      const result = await listFolders(next, controller.signal);
      if (!controller.signal.aborted) {
        setListing(result);
        if (!pathEdited.current) setPath(result.path);
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "This folder could not be opened.");
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    void navigate(initialPath);
    return () => job.current?.abort();
  }, [initialPath, navigate]);

  return <MenuScreen title="Choose a folder" icon={FolderOpen} close={close} closeLabel="Close folder chooser" bodyClass="folder-picker">
    <form className="menu-input-row" onSubmit={e => {e.preventDefault(); void navigate(path || undefined);}}>
      <label className="menu-field"><span>Folder path</span><input className="menu-input folder-path" value={path} spellCheck={false} autoComplete="off"
        onChange={e => {pathEdited.current = true; setPath(e.target.value);}} placeholder="Enter a folder path"/></label>
      <button type="submit" className="menu-button">Go</button>
    </form>
    {error && <p className="menu-error" role="alert">{error}</p>}
    <div className="menu-list folder-list" aria-busy={loading}>
      {loading ? <p>Reading folders…</p> : <>
        {listing?.parent && <button onClick={() => void navigate(listing.parent!)}><ArrowUp/><span>Parent folder</span></button>}
        {listing?.folders.map(item => <button key={item.path} onClick={() => void navigate(item.path)}>
          <Folder/><span>{item.name}</span><ChevronRight/></button>)}
        {listing && listing.folders.length === 0 && <p>No subfolders.</p>}
      </>}
    </div>
    <footer className="menu-form-actions"><button className="menu-button primary" disabled={loading || !path.trim()}
      onClick={() => select(path)}><Check aria-hidden="true"/>Use this folder</button></footer>
  </MenuScreen>;
}
