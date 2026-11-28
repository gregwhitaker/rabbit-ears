import {expect, test, type Page} from "@playwright/test";

const channel = "UC" + "c".repeat(22);
const playlist = "PL_series";
const start = Date.UTC(2025, 5, 1, 20);
const menu = (page: Page) => page.getByRole("button", {name: "Television menu", exact: true});

async function youtubeFixture(page: Page, playlistVideos = () => ["film001", "film002"]) {
  const lookups: string[] = [];
  await page.route("https://www.googleapis.com/youtube/v3/**", async route => {
    const url = new URL(route.request().url());
    const resource = url.pathname.split("/").pop()!;
    const query = url.searchParams;
    lookups.push(resource);
    let items;
    if (resource === "channels") {
      items = [{id: channel, snippet: {title: "Workshop TV"}, contentDetails: {relatedPlaylists: {uploads: "UU_workshop"}}}];
    } else if (resource === "playlists") {
      items = query.get("id") === playlist ? [{snippet: {title: "Film Night"}}] : [];
    } else if (resource === "playlistItems") {
      const ids = query.get("playlistId") === playlist ? playlistVideos() : ["workshop001"];
      items = ids.map(videoId => ({contentDetails: {videoId}}));
    } else if (resource === "videos") {
      items = query.get("id")!.split(",").map(id => ({
        id, snippet: {title: id}, contentDetails: {duration: "PT10M"}, status: {embeddable: true, privacyStatus: "public"}
      }));
    } else throw new Error("Unexpected lookup: " + resource);
    await route.fulfill({json: {items}});
  });
  // Simulate the documented player events. The iframe exposes only what the TV
  // passed to the player, so the tests can inspect offsets, audio and teardown.
  await page.route("https://www.youtube.com/iframe_api", route => route.fulfill({contentType: "application/javascript", body: `
    window.YT = {Player: class {
      constructor(host, options) {
        this.events = options.events;
        this.frame = document.createElement("iframe");
        host.replaceWith(this.frame);
        this.ended = () => this.events.onStateChange({data: 0});
        this.error = () => this.events.onError({data: 101});
        this.blocked = () => this.events.onAutoplayBlocked();
        window.addEventListener("finish-video", this.ended);
        window.addEventListener("fail-video", this.error);
        window.addEventListener("block-video", this.blocked);
        queueMicrotask(() => this.events.onReady({target: this}));
      }
      getIframe() { return this.frame; }
      destroy() {
        this.frame.remove();
        window.removeEventListener("finish-video", this.ended);
        window.removeEventListener("fail-video", this.error);
        window.removeEventListener("block-video", this.blocked);
      }
      loadVideoById({videoId, startSeconds}) {
        this.frame.dataset.video = videoId;
        this.frame.dataset.start = startSeconds;
        this.events.onStateChange({data: 1});
      }
      setVolume(value) { this.frame.dataset.volume = value; }
      mute() { this.frame.dataset.muted = "true"; }
      unMute() { this.frame.dataset.muted = "false"; }
    }};
    window.onYouTubeIframeAPIReady();
  `}));
  return lookups;
}

async function add(page: Page, link: string) {
  await menu(page).click();
  await page.getByRole("button", {name: "Add YouTube channel"}).click();
  await page.getByLabel("Channel or playlist").fill(link);
  const key = page.getByLabel("Local API key");
  if (await key.isVisible()) await key.fill("test-key");
  await page.getByRole("button", {name: "Add to dial"}).click();
}

test("pasted channels and playlists share the dial, restore playback and keep YouTube ads uninterrupted", async ({page}) => {
  const lookups = await youtubeFixture(page);
  await page.clock.install({time: start});
  await page.goto("./");
  await add(page, "@Workshop");
  const dial = page.locator(".channel-window");
  const player = page.locator(".youtube-player iframe");
  await expect(dial).toHaveText("05");
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await expect(player).toHaveAttribute("data-muted", "true");
  await page.getByRole("button", {name: "Unmute", exact: true}).click();
  await expect(player).toHaveAttribute("data-muted", "false");
  await expect(page.locator("video, .station-id, .glass.scanlines")).toHaveCount(0);

  await add(page, "https://www.youtube.com/watch?v=film001&list=" + playlist);
  await expect(dial).toHaveText("06");
  await expect(player).toHaveAttribute("data-video", "film001");
  await add(page, "https://www.youtube.com/playlist?list=" + playlist);
  await expect(dial).toHaveText("06");
  await expect(player).toHaveAttribute("data-video", "film001");
  const first = Number(await player.getAttribute("data-start"));
  expect(first).toBeGreaterThan(0);
  await page.getByRole("button", {name: "Previous channel", exact: true}).click();
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await page.clock.fastForward(7000);
  await page.keyboard.type("06");
  await expect(player).toHaveAttribute("data-video", "film001");
  expect(Number(await player.getAttribute("data-start"))).toBeGreaterThanOrEqual(first + 7);

  const lastOffset = Number(await player.getAttribute("data-start"));
  await page.clock.fastForward(Math.ceil((600 - lastOffset + 8) * 1000));
  await expect(player).toHaveAttribute("data-video", "film001");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-video")));
  await expect(player).toHaveAttribute("data-video", "film002");
  await page.evaluate(() => window.dispatchEvent(new Event("block-video")));
  await page.getByRole("button", {name: "Play live"}).click();
  await expect(page.getByRole("button", {name: "Play live"})).toHaveCount(0);
  const count = lookups.length;
  await page.reload();
  await expect(dial).toHaveText("06");
  await expect(player).toHaveAttribute("data-video", "film002");
  expect(lookups).toHaveLength(count);
  await page.getByRole("button", {name: "POWER", exact: true}).click();
  await expect(player).toHaveCount(0);
  await page.getByRole("button", {name: "POWER", exact: true}).click();
  await expect(player).toHaveAttribute("data-video", "film002");
  await page.setViewportSize({width: 280, height: 600});
  const bounds = await player.boundingBox();
  expect(bounds!.width).toBeGreaterThanOrEqual(200);
  expect(bounds!.height).toBeGreaterThanOrEqual(200);
  const panel = await page.locator(".hardware").boundingBox();
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(panel!.x);
  await page.setViewportSize({width: 1100, height: 800});
  await menu(page).click();
  await expect(player).toHaveCount(0);
  await expect(page.getByRole("option", {name: "05 · Workshop TV"})).toHaveCount(1);
  await expect(page.getByRole("option", {name: "06 · Film Night"})).toHaveCount(1);
  await expect(page.getByLabel("Commercials")).toHaveCount(0);
  await page.getByRole("button", {name: "Remove from dial"}).click();
  await expect(dial).toHaveText("02");
  await expect(page.locator("video")).toHaveCount(1);
  await page.reload();
  await menu(page).click();
  await expect(page.getByRole("option", {name: "05 · Workshop TV"})).toHaveCount(1);
  await expect(page.getByRole("option", {name: /Film Night/})).toHaveCount(0);
});

test("an inaccessible playlist leaves the dial intact and a failed embed recovers at the next slot", async ({page}) => {
  await youtubeFixture(page);
  await page.clock.install({time: start});
  await page.goto("./");
  await add(page, "https://www.youtube.com/playlist?list=PL_private");
  await expect(page.getByRole("alert")).toContainText("private or unavailable");
  await page.getByLabel("Channel or playlist").fill("https://www.youtube.com/playlist?list=" + playlist);
  await page.getByRole("button", {name: "Add to dial"}).click();
  const player = page.locator(".youtube-player iframe");
  await expect(player).toHaveAttribute("data-video", "film001");
  await expect(page.locator(".channel-window")).toHaveText("05");
  const offset = Number(await player.getAttribute("data-start"));
  await page.evaluate(() => window.dispatchEvent(new Event("fail-video")));
  await expect(page.getByText(/This video can’t play here/)).toBeVisible();
  await expect(player).toHaveCount(0);
  await page.clock.fastForward(Math.ceil((600 - offset + 1) * 1000));
  await expect(player).toHaveAttribute("data-video", "film002");
});

test("a saved YouTube station keeps its number in a folder lineup and can tune while the folder reconnects", async ({page}) => {
  await youtubeFixture(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", {value: async () => {
      const root = await navigator.storage.getDirectory();
      return root.getDirectoryHandle("Movies");
    }});
  });
  await page.goto("./");
  await add(page, "@Workshop");
  await expect(page.locator(".channel-window")).toHaveText("05");
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle("Movies", {create: true});
    const file = await dir.getFileHandle("Evening film.mp4", {create: true});
    const writer = await file.createWritable();
    await writer.write(await (await fetch("demo/apollo-11.mp4")).blob());
    await writer.close();
  });
  await menu(page).click();
  await page.getByRole("button", {name: "My video channels"}).click();
  await expect(page.locator("video")).toHaveAttribute("aria-label", "Evening film");
  await menu(page).click();
  await page.getByRole("combobox", {name: "Channel", exact: true}).selectOption({label: "05 · Workshop TV"});
  const player = page.locator(".youtube-player iframe");
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await page.reload();
  await expect(page.locator(".channel-window")).toHaveText("05");
  await expect(player).toHaveAttribute("data-video", "workshop001");
});

test("a daily playlist refresh picks up a new video at the next program boundary", async ({page}) => {
  let videos = ["film001", "film002"];
  await youtubeFixture(page, () => videos);
  await page.clock.install({time: start});
  await page.goto("./");
  await add(page, "https://www.youtube.com/playlist?list=" + playlist);
  const player = page.locator(".youtube-player iframe");
  await expect(player).toHaveAttribute("data-video", "film001");
  videos = ["newFilm"];
  await page.clock.setSystemTime(start + 24 * 60 * 60_000 + 2000);
  const lookup = page.waitForResponse(response => new URL(response.url()).searchParams.get("id") === "newFilm");
  await page.reload();
  await lookup;
  await expect(player).toHaveAttribute("data-video", "film001");
  const offset = Number(await player.getAttribute("data-start"));
  await page.clock.fastForward(Math.ceil((600 - offset) * 1000) + 50);
  await page.evaluate(() => window.dispatchEvent(new Event("finish-video")));
  await expect(player).toHaveAttribute("data-video", "newFilm");
  await expect(page.locator(".channel-window")).toHaveText("05");
});
