export const localEndpoint = "/__rabbit_ears";

export const isVideoPath = (path: string) => /\.(mp4|m4v|webm|ogv|ogg|mov|mkv|avi|mpg|mpeg|mts|m2ts|3gp)$/i.test(path);
export const isCuePath = (path: string) => /\.breaks\.json$/i.test(path);

export interface FolderListing {
  path: string;
  parent: string | null;
  folders: {name: string; path: string}[];
}

export interface DiskEntry {
  path: string;
  size: number;
  modified: number;
  source: string;
}

export interface DiskLibrary {
  path: string;
  name: string;
  watchUrl: string;
  entries: DiskEntry[];
  issues: string[];
}
