import {watch} from "chokidar";
import type {ServerResponse} from "node:http";
import {relative, sep} from "node:path";
import {isCuePath, isVideoPath} from "../shared/localFolder";

function watchRoot(root: string) {
  const clients = new Set<ServerResponse>();
  let ready = false;
  let batch: ReturnType<typeof setTimeout>;
  let fallback: ReturnType<typeof setInterval> | undefined;
  const sendChange = () => {
    ready = true;
    for (const client of clients) client.write("data: changed\n\n");
  };
  const watcher = watch(root, {
    persistent: false, ignoreInitial: true, followSymlinks: false,
    awaitWriteFinish: {stabilityThreshold: 1200, pollInterval: 200},
    ignored: (path, stats) => relative(root, path).split(sep).some(part => part.startsWith(".")) ||
      Boolean(stats?.isFile() && !isVideoPath(path) && !isCuePath(path))
  });
  watcher.on("ready", sendChange);
  watcher.on("all", (event, path) => {
    if (event.endsWith("Dir") || (!isVideoPath(path) && !isCuePath(path))) return;
    clearTimeout(batch);
    batch = setTimeout(sendChange, 200);
  });
  watcher.on("error", () => {
    // Some filesystems cannot deliver native watch events.
    fallback ??= setInterval(sendChange, 5000);
  });
  return {
    clients,
    add(response: ServerResponse) {
      clients.add(response);
      // Reconcile changes made between the original scan and subscription (also on reconnect).
      if (ready) response.write("data: changed\n\n");
    },
    close() {
      clearTimeout(batch);
      clearInterval(fallback);
      for (const response of clients) response.end();
      clients.clear();
      void watcher.close();
    }
  };
}

export function folderEvents() {
  const roots = new Map<string, ReturnType<typeof watchRoot>>();
  return {
    subscribe(root: string, response: ServerResponse) {
      const group = roots.get(root) ?? watchRoot(root);
      roots.set(root, group);
      response.writeHead(200, {"Content-Type": "text/event-stream", "X-Accel-Buffering": "no"});
      response.write("retry: 2000\n\n");
      group.add(response);
      response.once("close", () => {
        group.clients.delete(response);
        if (!group.clients.size && roots.get(root) === group) {
          roots.delete(root);
          group.close();
        }
      });
    },
    close() {
      for (const group of roots.values()) group.close();
      roots.clear();
    }
  };
}
