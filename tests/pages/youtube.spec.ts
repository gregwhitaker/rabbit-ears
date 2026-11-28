import {expect, test, type Page} from "@playwright/test";

const channel = "UC" + "c".repeat(22);
const uploads = "UU" + channel.slice(2);
const playlist = "PL_series";
const start = Date.UTC(2025, 5, 1, 20);
const menu = (page: Page) => page.getByRole("button", {name: "Television menu", exact: true});

async function youtubeFixture(page: Page, playlistVideos = () => ["film001", "film002"]) {
  const lookups: string[] = [];
  // Also exercise the public path in builds with an optional site key.
  await page.route("https://www.googleapis.com/youtube/v3/**", route => route.fulfill({status: 403, json: {}}));
  await page.route("https://api.rss2json.com/v1/api.json?**", async route => {
    lookups.push("feed");
    await route.fulfill({json: {status: "ok", feed: {link: "https://www.youtube.com/channel/" + channel}}});
  });
  await page.route("https://www.youtube.com/oembed?**", async route => {
    const url = new URL(new URL(route.request().url()).searchParams.get("url")!);
    const id = url.searchParams.get("list");
    lookups.push("oembed");
    if (id !== playlist && id !== uploads) { await route.fulfill({status: 404}); return; }
    await route.fulfill({json: {title: id === playlist ? "Film Night" : "Uploads from Workshop TV", author_name: "Workshop TV"}});
  });
  await page.exposeFunction("testPlaylist", (id: string) => {
    lookups.push("playlist");
    return id === playlist ? playlistVideos() : ["workshop001"];
  });
  // Simulate the documented player events. The iframe exposes only what the TV
  // passed to the player, so the tests can inspect offsets, audio and teardown.
  await page.route("https://www.youtube.com/iframe_api", route => route.fulfill({contentType: "application/javascript", body: `
    window.YT = {Player: class {
      constructor(host, options) {
        this.events = options.events;
        this.frame = document.createElement("iframe");
        host.replaceWith(this.frame);
        if (options.playerVars.list) {
          this.frame.dataset.lookup = options.playerVars.list;
          window.testPlaylist(options.playerVars.list).then(ids => {this.ids = ids; this.events.onReady({target: this});});
          return;
        }
        this.ended = () => this.events.onStateChange({data: 0});
        this.error = () => this.events.onError({data: 101});
        this.blocked = () => this.events.onAutoplayBlocked();
        window.addEventListener("finish-video", this.ended);
        window.addEventListener("fail-video", this.error);
        window.addEventListener("block-video", this.blocked);
        queueMicrotask(() => this.events.onReady({target: this}));
      }
      getPlaylist() { return this.ids; }
      cueVideoById(id) {
        this.cued = id; this.frame.title = id;
        if (id === "unavailable") this.events.onError({data: 150});
      }
      getVideoUrl() { return "https://www.youtube.com/watch?v=" + this.cued; }
      getPlayerState() { return this.cued && this.cued !== "waiting" ? 5 : -1; }
      getVideoData() { return {video_id: this.cued, title: this.cued, isLive: this.cued === "live"}; }
      getDuration() { return 600; }
      getIframe() { return this.frame; }
      destroy() {
        this.frame.remove();
        if (this.ids) return;
        window.removeEventListener("finish-video", this.ended);
        window.removeEventListener("fail-video", this.error);
        window.removeEventListener("block-video", this.blocked);
      }
      loadVideoById({videoId, startSeconds}) {
        if (this.ids) throw new Error("Discovery attempted playback");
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
  await expect(page.locator("input[type=password]")).toHaveCount(0);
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
  await add(page, "https://www.youtube.com/channel/" + channel);
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await expect(dial).toHaveText("05");
  expect(lookups.filter(call => call === "feed")).toHaveLength(1);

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
  await page.reload();
  await expect(player).toHaveAttribute("data-video", "film001");
  await menu(page).click();
  await expect(page.getByText("New lineup starts with the next program.")).toBeVisible();
  await page.getByRole("button", {name: "Close menu"}).click();
  await expect(player).toHaveAttribute("data-video", "film001");
  const offset = Number(await player.getAttribute("data-start"));
  await page.clock.fastForward(Math.ceil((600 - offset) * 1000) + 50);
  await page.evaluate(() => window.dispatchEvent(new Event("finish-video")));
  await expect(player).toHaveAttribute("data-video", "newFilm");
  await expect(page.locator(".channel-window")).toHaveText("05");
});

test("canceling a key-free import discards its partial lineup and releases the cued player", async ({page}) => {
  let videos = ["film001", "waiting"];
  await youtubeFixture(page, () => videos);
  await page.goto("./");
  await add(page, "youtube.com/playlist?list=" + playlist);
  await expect(page.getByRole("button", {name: "Reading 1 of 2 videos…"})).toBeVisible();
  await page.getByRole("button", {name: "Cancel", exact: true}).click();
  await expect(page.locator("iframe[data-lookup]")).toHaveCount(0);
  await expect(page.getByRole("option", {name: /Film Night/})).toHaveCount(0);
  await page.getByRole("button", {name: "Close menu"}).click();
  videos = ["unavailable", "live", "film001"];
  await add(page, "youtube.com/playlist?list=" + playlist);
  await expect(page.locator(".youtube-player iframe")).toHaveAttribute("data-video", "film001");
  await expect(page.locator(".channel-window")).toHaveText("05");
  await expect(page.locator("iframe[data-lookup]")).toHaveCount(0);
});
