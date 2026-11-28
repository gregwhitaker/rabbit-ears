import {localEndpoint, type DiskLibrary, type FolderListing} from "../shared/localFolder";

async function request<T>(route: string, path: string | undefined, signal: AbortSignal): Promise<T> {
  const response = await fetch(localEndpoint + route, {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({path}), signal
  });
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("Open the television through its local server to read a folder.");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "The folder could not be opened.");
  return result;
}

export const listFolders = (path: string | undefined, signal: AbortSignal) => request<FolderListing>("/folders", path, signal);
export const readDiskLibrary = (path: string | undefined, signal: AbortSignal) => request<DiskLibrary | null>("/library", path, signal);
