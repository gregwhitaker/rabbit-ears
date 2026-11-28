export const cleetusUploads = "UUh8f8vssLddD2PbnU3Ag_Bw";
export const smarterUploads = "UU6107grRI4m0o2-emgoDnAA";

export function isDefaultUploadsLookup(url: URL) {
  if (url.origin === "https://www.googleapis.com" && url.pathname === "/youtube/v3/channels") {
    return [cleetusUploads, smarterUploads].some(id => url.searchParams.get("id") === "UC" + id.slice(2));
  }
  if (url.origin !== "https://www.youtube.com" || url.pathname !== "/oembed") return false;
  return [cleetusUploads, smarterUploads].some(id => url.searchParams.get("url") === "https://www.youtube.com/playlist?list=" + id);
}
