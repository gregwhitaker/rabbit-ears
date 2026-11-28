import {createHash, createHmac, randomBytes} from "node:crypto";
import {opendir, readdir, realpath, stat} from "node:fs/promises";
import type {IncomingMessage, ServerResponse} from "node:http";
import {homedir} from "node:os";
import {basename, dirname, isAbsolute, join, resolve} from "node:path";
import send from "send";
import type {Connect, Plugin} from "vite";
import {isCuePath, isVideoPath, localEndpoint, type DiskLibrary, type FolderListing} from "../shared/localFolder";
import {folderEvents} from "./folderEvents";

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
const loopbackPeers = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

function json(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, {"Content-Type": "application/json"});
  response.end(JSON.stringify(value));
}

async function readPath(request: IncomingMessage): Promise<string | undefined> {
  const buffers: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 16_384) throw new Error("Folder path is too long.");
    buffers.push(chunk);
  }
  const {path} = JSON.parse(Buffer.concat(buffers).toString());
  if (path === undefined) return;
  if (typeof path !== "string") throw new Error("Enter a folder path.");
  const expanded = path === "~" ? homedir() : path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
  if (!isAbsolute(expanded)) throw new Error("Enter the full path to a folder.");
  return realpath(expanded);
}

async function browse(path?: string): Promise<FolderListing> {
  const home = homedir();
  const defaultFolder = join(home, process.platform === "darwin" ? "Movies" : "Videos");
  const current = path ?? await realpath(defaultFolder).catch(() => home);
  const entries = await readdir(current, {withFileTypes: true});
  const folders = entries.filter(e => e.isDirectory() && !e.name.startsWith("."))
    .map(e => ({name: e.name, path: join(current, e.name)}))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}));
  return {path: current, parent: dirname(current) === current ? null : dirname(current), folders};
}

function localMiddleware(projectVideos: string, events: ReturnType<typeof folderEvents>): Connect.NextHandleFunction {
  const secret = randomBytes(32);
  const libraries = new Map<string, {root: string; files: Map<string, string>}>();
  const configured = process.env.RABBIT_EARS_FOLDER;
  const defaultPath = configured ? resolve(configured) : projectVideos;

  async function index(root: string): Promise<DiskLibrary> {
    const token = createHmac("sha256", secret).update(root).digest("base64url");
    const files = new Map<string, string>();
    const result: DiskLibrary = {name: basename(root) || root, path: root,
      watchUrl: localEndpoint + "/watch/" + token, entries: [], issues: []};
    async function walk(directory: string, prefix: string) {
      for await (const item of await opendir(directory)) {
        if (item.name.startsWith(".") || item.isSymbolicLink()) continue;
        const relative = prefix + item.name;
        const fullPath = join(directory, item.name);
        try {
          if (item.isDirectory()) await walk(fullPath, relative + "/");
          else if (item.isFile() && (isVideoPath(relative) || isCuePath(relative))) {
            const {size, mtimeMs} = await stat(fullPath);
            const key = createHash("sha256").update(relative).digest("base64url");
            files.set(key, fullPath);
            result.entries.push({path: relative, size, modified: Math.trunc(mtimeMs),
              source: localEndpoint + "/media/" + token + "/" + key});
          }
        } catch { result.issues.push(relative + " — could not be read."); }
      }
    }
    await walk(root, "");
    libraries.set(token, {root, files});
    return result;
  }

  return async (req, res, next) => {
    const endpoint = req.url?.split("?")[0] ?? "";
    if (!endpoint.startsWith(localEndpoint + "/")) { next(); return; }
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      const host = new URL("http://" + req.headers.host);
      const origin = req.headers.origin;
      const foreignOrigin = !!origin && origin !== host.origin && origin !== "https://" + host.host;
      if (!loopback.has(host.hostname) || !loopbackPeers.has(req.socket.remoteAddress ?? "") ||
        foreignOrigin || req.headers["sec-fetch-site"] === "cross-site") {
        json(res, 403, {error: "Open Rabbit Ears on this computer to read a folder."}); return;
      }
      if (endpoint === localEndpoint + "/folders" || endpoint === localEndpoint + "/library") {
        if (req.method !== "POST") { json(res, 405, {error: "Use the folder chooser."}); return; }
        // Cross-origin forms and top-level navigations cannot authorize a filesystem read.
        if (!origin || req.headers["content-type"]?.split(";")[0] !== "application/json") {
          json(res, 403, {error: "Choose the folder from the television."}); return;
        }
        const path = await readPath(req);
        if (endpoint.endsWith("/folders")) { json(res, 200, await browse(path)); return; }
        const root = path ?? await realpath(defaultPath).catch((err: NodeJS.ErrnoException) => {
          if (!configured && err.code === "ENOENT") return undefined;
          throw err;
        });
        json(res, 200, root ? await index(root) : null);
        return;
      }
      if (req.method === "GET" || req.method === "HEAD") {
        const [kind, token, key, extra] = endpoint.slice(localEndpoint.length + 1).split("/");
        const library = libraries.get(token);
        if (kind === "watch" && req.method === "GET" && key === undefined && library) {
          events.subscribe(library.root, res);
          return;
        }
        const file = kind === "media" && extra === undefined ? library?.files.get(key) : undefined;
        if (file && await realpath(file) === file) {
          send(req, "/" + encodeURIComponent(basename(file)), {root: dirname(file), cacheControl: false})
            .on("error", (error: {status?: number}) => {
              if (!res.headersSent) json(res, error.status ?? 404, {error: "File unavailable."});
              else res.destroy();
            }).pipe(res);
          return;
        }
      }
      json(res, 404, {error: "File unavailable."});
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      const message = code === "ENOENT" ? "Folder or file couldn’t be found." :
        code === "EACCES" || code === "EPERM" ? "This folder cannot be read. Check its permissions." :
        code === "ENOTDIR" ? "Choose a folder containing videos." :
        error instanceof Error ? error.message : "This folder cannot be read.";
      json(res, code === "ENOENT" ? 404 : 400, {error: message});
    }
  };
}

export function localFolders(projectVideos: string): Plugin {
  const events = folderEvents();
  return {
    name: "rabbit-ears-local-folders",
    configureServer(server) { server.middlewares.use(localMiddleware(projectVideos, events)); },
    configurePreviewServer(server) {
      server.middlewares.use(localMiddleware(projectVideos, events));
      server.httpServer.once("close", events.close);
    },
    closeBundle: events.close
  };
}
