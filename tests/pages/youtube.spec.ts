import {expect, test, type Page} from "@playwright/test";
import {cleetusUploads, smarterUploads} from "./defaultUploads";

const channel = "UC" + "c".repeat(22);
const uploads = "UU" + channel.slice(2);
const playlist = "PL_series";
const start = Date.UTC(2025, 5, 1, 20);
const menu = (page: Page) => page.getByRole("button", {name: "Television menu", exact: true});
const selectedPlayer = ".youtube-glass[aria-hidden='false'] .youtube-player iframe";
const videoSizes: Record<string, [number, number]> = {workshop001: [1920, 1080], film001: [1440, 1080], film002: [720, 1280]};

async function youtubeFixture(page: Page, playlistVideos = () => ["film001", "film002"], ignoresStartFor = "") {
  const lookups: string[] = [];
  // Also exercise the public path in builds with an optional site key.
  await page.route("https://www.googleapis.com/youtube/v3/**", route => route.fulfill({status: 403, json: {}}));
  await page.route("https://api.rss2json.com/v1/api.json?**", async route => {
    lookups.push("feed");
    await route.fulfill({json: {status: "ok", feed: {link: "https://www.youtube.com/channel/" + channel}}});
  });
  await page.route("https://www.youtube.com/oembed?**", async route => {
    const url = new URL(new URL(route.request().url()).searchParams.get("url")!);
    const videoId = url.searchParams.get("v");
    if (videoId) {
      const [width, height] = videoSizes[videoId] ?? [1920, 1080];
      await route.fulfill({json: {width, height}});
      return;
    }
    const id = url.searchParams.get("list");
    if (id === cleetusUploads || id === smarterUploads) {
      await route.fulfill({json: {author_name: id === cleetusUploads ? "Cleetus McFarland" : "SmarterEveryDay"}});
      return;
    }
    lookups.push("oembed");
    if (id !== playlist && id !== uploads) { await route.fulfill({status: 404}); return; }
    await route.fulfill({json: {title: id === playlist ? "Film Night" : "Uploads from Workshop TV", author_name: "Workshop TV"}});
  });
  await page.exposeFunction("testPlaylist", (id: string) => {
    if (id === cleetusUploads) return ["live", "cleetusLatest", "cleetusSecond", "cleetusThird", "waiting"];
    if (id === smarterUploads) return ["smarterLatest", "smarterSecond", "smarterThird", "waiting"];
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
        if (options.videoId) this.frame.dataset.poster = options.videoId;
        this.frame.dataset.autoplay = options.playerVars.autoplay;
        const selected = () => this.frame.closest(".youtube-glass").getAttribute("aria-hidden") === "false";
        this.ended = () => {if (selected()) this.events.onStateChange({data: 0});};
        this.error = () => {if (selected()) this.events.onError({data: 101});};
        this.blocked = () => {if (selected()) this.events.onAutoplayBlocked();};
        this.playEvent = () => {if (selected()) this.changeState(1);};
        window.addEventListener("finish-video", this.ended);
        window.addEventListener("fail-video", this.error);
        window.addEventListener("block-video", this.blocked);
        window.addEventListener("play-video", this.playEvent);
        queueMicrotask(() => this.events.onReady({target: this}));
      }
      getPlaylist() { return this.ids; }
      cueVideoById(id) {
        this.cued = id; this.frame.title = id;
        if (id === "unavailable") this.events.onError({data: 150});
      }
      getVideoUrl() { return "https://www.youtube.com/watch?v=" + (this.frame.dataset.video ?? this.cued); }
      getPlayerState() { return this.state ?? (this.cued && this.cued !== "waiting" ? 5 : -1); }
      getOptions(module) { return module === "captions" && this.captionOptionsReady ? ["track"] : []; }
      setOption(module, option, value) {
        if (this.getOptions(module).includes(option)) this.frame.dataset.captions = value.languageCode ?? "off";
      }
      changeState(value) {
        this.state = value;
        this.frame.dataset.state = String(value);
        this.events.onStateChange({data: value});
      }
      getVideoData() { return {video_id: this.frame.dataset.video ?? this.cued, title: this.cued, isLive: this.cued === "live"}; }
      getDuration() {
        const {video, loadedAt} = this.frame.dataset;
        if (video === ${JSON.stringify(ignoresStartFor)} && Date.now() - Number(loadedAt) < 650) return 0;
        return 600;
      }
      getIframe() { return this.frame; }
      getCurrentTime() { return (Date.now() - Number(this.frame.dataset.playingSince)) / 1000; }
      seekTo(seconds) {
        this.frame.dataset.playingSince = Date.now() - seconds * 1000;
        this.frame.dataset.seek = seconds;
      }
      destroy() {
        this.frame.remove();
        if (this.ids) return;
        window.removeEventListener("finish-video", this.ended);
        window.removeEventListener("fail-video", this.error);
        window.removeEventListener("block-video", this.blocked);
        window.removeEventListener("play-video", this.playEvent);
      }
      loadVideoById({videoId, startSeconds}) {
        if (this.ids) throw new Error("Discovery attempted playback");
        this.frame.dataset.video = videoId;
        this.frame.dataset.start = startSeconds;
        this.frame.dataset.loadedAt = Date.now();
        const actualStart = videoId === ${JSON.stringify(ignoresStartFor)} ? 0 : startSeconds;
        this.frame.dataset.playingSince = Date.now() - actualStart * 1000;
        delete this.frame.dataset.seek;
        this.frame.dataset.loads = String(Number(this.frame.dataset.loads ?? 0) + 1);
        this.frame.dataset.mutedAtLoad = this.frame.dataset.muted;
        const [w,h] = (${JSON.stringify(videoSizes)})[videoId] || [1920,1080];
        this.frame.srcdoc = '<style>html,body,svg{margin:0;width:100%;height:100%;display:block;background:black}</style>' +
          '<svg viewBox="0 0 '+w+' '+h+'"><rect id="picture" width="'+w+'" height="'+h+'" fill="teal"/></svg>';
        // Restore a saved track on every video. The first video's caption options arrive after playback starts.
        this.frame.dataset.captions = "en";
        this.changeState(videoId === "buffering" ? 3 : 1);
        if (!this.captionOptionsReady) {
          this.captionOptionsReady = true;
          this.events.onApiChange?.({target: this});
        }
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

async function expectFilledPicture(page: Page, aspect: number, zoom = 1) {
  const tube = (await page.getByTestId("screen").boundingBox())!;
  const picture = page.frameLocator(selectedPlayer).locator("#picture");
  await expect(async () => {
    const box = (await picture.boundingBox())!;
    expect(Math.abs(box.width - Math.max(tube.width, tube.height * aspect) * zoom)).toBeLessThan(1);
    expect(Math.abs(box.height - Math.max(tube.height, tube.width / aspect) * zoom)).toBeLessThan(1);
    expect(box.x + box.width / 2).toBeCloseTo(tube.x + tube.width / 2, 0);
    expect(box.y + box.height / 2).toBeCloseTo(tube.y + tube.height / 2, 0);
  }).toPass({timeout: 5000});
}

test("pasted channels and playlists share the dial, restore playback and keep YouTube ads uninterrupted", async ({page}) => {
  const lookups = await youtubeFixture(page);
  await page.clock.install({time: start});
  await page.goto("./");
  const info = page.getByTestId("screen").locator(".station-id");
  await expect(info).toBeVisible();
  const localInfo = (await info.boundingBox())!;
  await add(page, "@Workshop");
  const dial = page.locator(".channel-window");
  const player = page.locator(selectedPlayer);
  await expect(dial).toHaveText("07");
  await expect(info.locator("strong")).toHaveText("CH 07");
  await expect(info.locator("span")).toHaveText("Workshop TV");
  await expect(info.locator("small")).toHaveText("workshop001");
  expect(await info.boundingBox()).toMatchObject({x: localInfo.x, y: localInfo.y});
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await expect(player).toHaveAttribute("data-muted", "true");
  await expect(player).toHaveAttribute("data-captions", "off");
  await page.getByRole("button", {name: "Unmute", exact: true}).click();
  await expect(player).toHaveAttribute("data-muted", "false");
  await expect(page.locator("video")).toHaveCount(0);
  await add(page, "https://www.youtube.com/channel/" + channel);
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await expect(dial).toHaveText("07");
  expect(lookups.filter(call => call === "feed")).toHaveLength(1);

  await add(page, "https://www.youtube.com/watch?v=film001&list=" + playlist);
  await expect(dial).toHaveText("08");
  await expect(player).toHaveAttribute("data-video", "film001");
  await expectFilledPicture(page, 4 / 3);
  await add(page, "https://www.youtube.com/playlist?list=" + playlist);
  await expect(dial).toHaveText("08");
  await expect(player).toHaveAttribute("data-video", "film001");
  const first = Number(await player.getAttribute("data-start"));
  expect(first).toBeGreaterThan(0);
  await page.getByRole("button", {name: "Previous channel", exact: true}).click();
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await page.clock.fastForward(7000);
  await expect(info).toHaveCount(0);
  await page.keyboard.type("08");
  await expect(player).toHaveAttribute("data-video", "film001");
  await expect(info.locator("strong")).toHaveText("CH 08");
  await expect(info.locator("span")).toHaveText("Film Night");
  expect(Number(await player.getAttribute("data-start"))).toBe(first);

  const lastOffset = Number(await player.getAttribute("data-start"));
  await page.clock.fastForward(Math.ceil((600 - lastOffset + 8) * 1000));
  await expect(player).toHaveAttribute("data-video", "film001");
  await page.keyboard.press("i");
  await expect(info.locator("small")).toHaveText("film001");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-video")));
  await expect(player).toHaveAttribute("data-video", "film002");
  await expect(info.locator("small")).toHaveText("film002");
  await expect(player).toHaveAttribute("data-captions", "off");
  await expectFilledPicture(page, 9 / 16);
  await page.evaluate(() => window.dispatchEvent(new Event("block-video")));
  await page.getByRole("button", {name: "Play live"}).click();
  await expect(page.getByRole("button", {name: "Play live"})).toHaveCount(0);
  const count = lookups.length;
  await page.reload();
  await expect(dial).toHaveText("08");
  await expect(player).toHaveAttribute("data-video", "film002");
  expect(lookups).toHaveLength(count);
  await page.getByRole("button", {name: "POWER", exact: true}).click();
  await expect(player).toHaveCount(0);
  await page.getByRole("button", {name: "POWER", exact: true}).click();
  await expect(player).toHaveAttribute("data-video", "film002");
  await menu(page).click();
  await expect(player).toHaveCount(0);
  await expect(page.getByRole("option", {name: "07 · Workshop TV"})).toHaveCount(1);
  await expect(page.getByRole("option", {name: "08 · Film Night"})).toHaveCount(1);
  await expect(page.getByLabel("Commercials")).toHaveCount(0);
  await page.getByRole("button", {name: "Remove from dial"}).click();
  await expect(dial).toHaveText("02");
  await expect(page.locator("video")).toHaveCount(1);
  await page.reload();
  await menu(page).click();
  await expect(page.getByRole("option", {name: "07 · Workshop TV"})).toHaveCount(1);
  await expect(page.getByRole("option", {name: /Film Night/})).toHaveCount(0);
  const channelPicker = page.getByRole("combobox", {name: "Channel", exact: true});
  await channelPicker.selectOption({label: "07 · Workshop TV"});
  await page.getByRole("button", {name: "Remove from dial"}).click();
  await expect(page.getByRole("option", {name: "07 · Workshop TV"})).toHaveCount(0);
  await expect(channelPicker.locator("option:checked")).toHaveText("02 · National Parks");
  await expect(dial).toHaveText("02");
});

test("YouTube crops the picture to the rounded tube and remembers picture size and scanlines", async ({page}) => {
  await youtubeFixture(page);
  await page.goto("./");
  const glass = page.getByTestId("screen");
  const scanlines = () => glass.evaluate(el => {
    const layer = getComputedStyle(el, "::before");
    return layer.content === "none" ? "none" : layer.backgroundImage;
  });
  await page.setViewportSize({width: 280, height: 600});
  const smallTube = await glass.boundingBox();
  await page.setViewportSize({width: 1100, height: 800});
  const desktopTube = await glass.boundingBox();
  const lines = await scanlines();
  expect(lines).toContain("repeating-linear-gradient");
  await add(page, "@Workshop");
  const player = page.locator(selectedPlayer);
  await expect(player).toHaveAttribute("data-video", "workshop001");
  expect(await glass.boundingBox()).toEqual(desktopTube);
  await expectFilledPicture(page, 16 / 9);
  expect(await scanlines()).toBe(lines);
  expect(await glass.evaluate(el => {
    const {x, y, width, height} = el.getBoundingClientRect();
    const pictureButton = el.querySelector(".youtube-controls");
    return {center: document.elementFromPoint(x + width / 2, y + height / 2) === pictureButton,
      corner: document.elementFromPoint(x + 1, y + 1) === pictureButton};
  })).toEqual({center: true, corner: false});

  await page.setViewportSize({width: 280, height: 600});
  const bounds = await glass.boundingBox();
  expect(bounds).toEqual(smallTube);
  await expectFilledPicture(page, 16 / 9);
  expect(bounds!.width).toBeGreaterThanOrEqual(200);
  expect(bounds!.height).toBeGreaterThanOrEqual(200);
  const panel = await page.locator(".hardware").boundingBox();
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(panel!.y);
  await menu(page).click();
  await expect(page.getByRole("link", {name: "workshop001"})).toHaveAttribute("href", "https://www.youtube.com/watch?v=workshop001");
  const toggle = page.getByLabel("Scanlines");
  await expect(toggle).toBeChecked();
  const size = page.getByLabel("Picture size");
  await expect(size).toHaveValue("fill");
  await size.selectOption("fit");
  await toggle.uncheck();
  await page.getByRole("button", {name: "Close menu"}).click();
  await page.reload();
  await expect(player).toHaveAttribute("data-video", "workshop001");
  expect(await player.boundingBox()).toEqual(smallTube);
  expect(await scanlines()).toBe("none");
  await menu(page).click();
  await expect(size).toHaveValue("fit");
  await size.selectOption("zoom");
  await toggle.check();
  await page.getByRole("button", {name: "Close menu"}).click();
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await expectFilledPicture(page, 16 / 9, 1.4);
  expect(await scanlines()).toBe(lines);
});

test("a first visit plays the latest upload as soon as it arrives and checks again an hour later", async ({page}) => {
  await youtubeFixture(page);
  await page.clock.install({time: start});
  let lookups = 0;
  let release!: () => void;
  const waitForUpload = new Promise<void>(resolve => { release = resolve; });
  await page.route(url => url.pathname === "/oembed" && !!url.searchParams.get("url")?.endsWith(cleetusUploads), async route => {
    lookups++;
    await waitForUpload;
    await route.fallback();
  });
  await page.goto("./");
  try {
    await expect.poll(() => lookups).toBe(1);
    await page.keyboard.type("05");
    await expect(page.locator(selectedPlayer)).toHaveAttribute("data-video", "25Iy2DqMMQg");
  } finally { release(); }
  await expect(page.locator(selectedPlayer)).toHaveAttribute("data-video", "cleetusLatest");
  await page.keyboard.type("01");
  const listing = page.getByRole("region", {name: "TV Guide"}).getByRole("button", {name: /^Tune to channel 05/});
  await expect(listing.locator(".guide-current strong")).toHaveText("cleetusLatest");
  await expect(listing.locator(".guide-next strong")).toHaveText("cleetusSecond");
  await page.clock.fastForward(60 * 60_000);
  await expect.poll(() => lookups).toBe(2);
});

test("a temporary failure on the first uploads check retries while the other station plays", async ({page}) => {
  await youtubeFixture(page);
  await page.clock.install({time: start});
  let attempts = 0;
  await page.route(url => url.pathname === "/oembed" && !!url.searchParams.get("url")?.endsWith(cleetusUploads),
    route => ++attempts === 1 ? route.abort() : route.fallback());
  await page.goto("./");
  await page.getByRole("button", {name: "Previous channel", exact: true}).click();
  const guide = page.getByRole("region", {name: "TV Guide"});
  const current = (number: string) => guide.getByRole("button", {name: new RegExp("^Tune to channel " + number)}).locator(".guide-current strong");
  await expect(current("06")).toHaveText("smarterLatest");
  await expect(current("05")).toContainText("Abandoned Racetrack");
  await page.clock.fastForward(31_000);
  await expect(current("05")).toHaveText("cleetusLatest");
  expect(attempts).toBe(2);
});

test("Cleetus McFarland, SmarterEveryDay and an imported neighbor tune through the same running players", async ({page}) => {
  await youtubeFixture(page);
  await page.route("https://api.open-meteo.com/**", route => route.abort());
  await page.clock.install({time: start});
  await page.goto("./");
  const current = page.locator(selectedPlayer);
  const standby = page.locator(".youtube-glass[aria-hidden='true'] iframe");
  const all = page.locator(".youtube-player iframe");
  const dial = page.locator(".channel-window");
  const forward = page.getByRole("button", {name: "Next channel", exact: true});
  const back = page.getByRole("button", {name: "Previous channel", exact: true});
  async function checkStandby(id: string) {
    const frame = standby.and(page.locator(`iframe[data-video="${id}"]`));
    await expect(frame).toHaveAttribute("data-state", "1");
    await expect(frame).toHaveAttribute("data-muted-at-load", "true");
    await expect(frame).toHaveAttribute("data-captions", "off");
    await expect(frame).toHaveAttribute("data-muted", "true");
    await frame.evaluate(el => {el.dataset.prepared = "yes";});
  }
  await add(page, "@Workshop");
  await expect(current).toHaveAttribute("data-video", "workshop001");
  await page.getByRole("button", {name: "Unmute", exact: true}).click();
  await page.keyboard.type("03");
  await expect(dial).toHaveText("03");
  await page.clock.fastForward(16_000);
  await expect(all).toHaveCount(0);

  await forward.click();
  await expect(dial).toHaveText("04");
  await checkStandby("cleetusLatest");
  await expect(page.locator(".youtube-interference")).toHaveCount(0);
  await page.clock.fastForward(2200);
  await forward.click();
  await expect(dial).toHaveText("05");
  await expect(current).toHaveAttribute("data-video", "cleetusLatest");
  await expect(current).toHaveAttribute("data-prepared", "yes");
  await expect(current).toHaveAttribute("data-loads", "1");
  await expect(current).toHaveAttribute("data-muted", "false");
  const overlay = page.locator(".youtube-interference");
  await expect(overlay).toBeVisible();
  expect(await overlay.evaluate(el => parseFloat(getComputedStyle(el).animationDelay))).toBeLessThan(-2);
  await page.clock.fastForward(3000);
  await expect(overlay).toHaveCount(0);

  await forward.click();
  await expect(dial).toHaveText("06");
  await expect(current).toHaveAttribute("data-video", "smarterLatest");
  await expect(standby).toHaveCount(2);
  await checkStandby("cleetusLatest");
  await checkStandby("workshop001");
  await page.clock.fastForward(5200);
  await forward.click();
  await expect(current).toHaveAttribute("data-video", "workshop001");
  await expect(current).toHaveAttribute("data-prepared", "yes");
  await expect(current).toHaveAttribute("data-loads", "1");
  await expect(overlay).toHaveCount(0);
  await expect(page.locator(".youtube-player iframe[data-muted='false']")).toHaveCount(1);

  await page.keyboard.type("01");
  await expect(dial).toHaveText("01");
  await page.clock.fastForward(16_000);
  await expect(all).toHaveCount(0);
  await back.click();
  await expect(dial).toHaveText("00");
  await checkStandby("workshop001");
  await page.clock.fastForward(5200);
  await back.click();
  await expect(current).toHaveAttribute("data-prepared", "yes");
  await expect(current).toHaveAttribute("data-loads", "1");
  await expect(overlay).toHaveCount(0);
  await page.getByRole("button", {name: "POWER", exact: true}).click();
  await expect(all).toHaveCount(0);
});

async function watchCleetus(page: Page) {
  await page.getByRole("button", {name: "Previous channel", exact: true}).click();
  await page.getByRole("button", {name: /^Tune to channel 05, Cleetus/}).click();
  await expect(page.locator(selectedPlayer)).toHaveAttribute("data-video", "cleetusLatest");
}

test("returning to Cleetus after several quick dial clicks keeps the playing picture", async ({page}) => {
  await youtubeFixture(page);
  await page.clock.install({time: start});
  await page.goto("./");
  await watchCleetus(page);
  const current = page.locator(selectedPlayer);
  await page.clock.fastForward(6000);
  await current.evaluate(el => { el.dataset.original = "yes"; });
  await page.getByRole("button", {name: "Unmute", exact: true}).click();
  const back = page.getByRole("button", {name: "Previous channel", exact: true});
  const forward = page.getByRole("button", {name: "Next channel", exact: true});
  for (let i = 0; i < 3; i++) await back.click();
  await expect(page.locator(".channel-window")).toHaveText("02");
  await expect(page.locator("iframe[data-original='yes']")).toHaveAttribute("data-muted", "true");
  for (let i = 0; i < 3; i++) await forward.click();
  await expect(current).toHaveAttribute("data-original", "yes");
  await expect(current).toHaveAttribute("data-loads", "1");
  await expect(current).toHaveAttribute("data-muted", "false");
  await expect(page.locator(".youtube-interference")).toHaveCount(0);
});

test("returning to Cleetus rejoins the broadcast when YouTube loses its position", async ({page}) => {
  await youtubeFixture(page, undefined, "cleetusLatest");
  await page.clock.install({time: start});
  await page.goto("./");
  const current = page.locator(selectedPlayer);
  const dial = page.locator(".channel-window");
  async function tune(number: string) {
    await page.keyboard.type(number);
    await expect(dial).toHaveText(number);
  }
  // Save the station's broadcast start from its first tune-in.
  await watchCleetus(page);
  const broadcastStart = await current.evaluate(el => Number(el.dataset.loadedAt) - Number(el.dataset.start) * 1000);
  const distanceFromBroadcast = () => current.evaluate((el, startMs) => Math.abs(Number(el.dataset.playingSince) - startMs), broadcastStart);

  await tune("02");
  await page.clock.fastForward(60_000);
  await expect(page.locator(".youtube-player iframe")).toHaveCount(0);
  await tune("05");
  await expect(current).toHaveAttribute("data-video", "cleetusLatest");
  await expect.poll(distanceFromBroadcast).toBeLessThan(2000);
  await expect(current).toHaveAttribute("data-loads", "1");

  await tune("06");
  await expect(current).toHaveAttribute("data-video", "smarterLatest");
  await page.clock.fastForward(60_000);
  await expect(current).not.toHaveAttribute("data-seek", /.+/);
  // The covered iframe can report PLAYING even if its playhead has reset to zero.
  const standby = page.locator("iframe[data-video='cleetusLatest']");
  await standby.evaluate(el => { el.dataset.playingSince = String(Date.now()); });
  await tune("05");
  await expect.poll(distanceFromBroadcast).toBeLessThan(2000);
  await expect(current).toHaveAttribute("data-loads", "1");
});

test("returning to a suspended neighbor joins the current airing after a program boundary", async ({page}) => {
  await youtubeFixture(page);
  await page.clock.install({time: start});
  await page.goto("./");
  const current = page.locator(selectedPlayer);
  await watchCleetus(page);
  const startSeconds = Number(await current.getAttribute("data-start"));
  await page.keyboard.type("06");
  await expect(current).toHaveAttribute("data-video", "smarterLatest");
  await page.clock.fastForward((600 - startSeconds + 30) * 1000);
  await page.keyboard.type("05");
  await expect(current).toHaveAttribute("data-video", "cleetusSecond");
  expect(Number(await current.getAttribute("data-start"))).toBeCloseTo(30, -1);
});

test("blue tracking interference moves across the playing picture and fades as the signal clears", async ({page}) => {
  await youtubeFixture(page, () => ["buffering"]);
  await page.clock.install({time: start});
  await page.goto("./");
  await add(page, "youtube.com/playlist?list=" + playlist);
  const view = page.getByTestId("screen").locator(".youtube-view");
  const player = view.locator("iframe");
  const overlay = view.locator("canvas.youtube-interference");
  await expect(player).toHaveAttribute("data-video", "buffering");
  await expect(player).not.toHaveAttribute("data-poster", /.+/);
  await expect(view).toHaveAttribute("aria-busy", "true");
  await expect(player).toBeVisible();
  expect(await overlay.boundingBox()).toEqual(await view.boundingBox());
  await expect(overlay).toHaveCSS("pointer-events", "none");
  const layers = await view.evaluate(el => {
    const z = (selector: string) => Number(getComputedStyle(el.querySelector(selector)!).zIndex);
    return [z(".youtube-player"), z(".youtube-interference"), z(".youtube-controls")];
  });
  expect(layers[0]).toBeLessThan(layers[1]);
  expect(layers[1]).toBeLessThan(layers[2]);
  const surface = view.locator(".youtube-player");
  await expect(surface).toHaveCSS("filter", /youtube-tracking/);
  const color = () => overlay.evaluate(el =>
    Array.from((el as HTMLCanvasElement).getContext("2d")!.getImageData(100, 72, 1, 1).data));
  const first = await color();
  expect(first[2]).toBeGreaterThan(first[0]);
  await expect.poll(color).not.toEqual(first);
  await page.emulateMedia({reducedMotion: "reduce"});
  await expect(surface).toHaveCSS("filter", "none");
  await page.clock.runFor(32); // Let the canvas paint its reduced-motion frame.
  const still = await color();
  await player.evaluate(el => {el.dataset.original = "yes";});
  await page.clock.fastForward(11_000);
  expect(await color()).toEqual(still);
  await expect(view).toHaveAttribute("data-reception", "tuning");
  await expect(page.getByRole("button", {name: "Play live"})).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("play-video")));
  await expect(view).toHaveAttribute("aria-busy", "false");
  await expect(page.getByRole("button", {name: "Play live"})).toHaveCount(0);
  await expect(view).toHaveAttribute("data-reception", "receiving");
  // The real picture should come through across the whole glass at mid-fade.
  await view.evaluate(el => {
    for (const animation of el.getAnimations({subtree: true})) {
      animation.pause();
      animation.currentTime = 2500;
    }
  });
  const tube = (await view.boundingBox())!;
  const sample = (x: number) => page.screenshot({clip: {
    x: Math.floor(tube.x + tube.width * x), y: Math.floor(tube.y + tube.height / 2), width: 8, height: 8
  }});
  const center = await sample(.5);
  const side = await sample(.2);
  await player.contentFrame().locator("#picture").evaluate(el => el.setAttribute("fill", "magenta"));
  expect((await sample(.5)).equals(center)).toBe(false);
  expect((await sample(.2)).equals(side)).toBe(false);
  await page.clock.fastForward(2600);
  await expect(overlay).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("play-video")));
  await page.clock.fastForward(2500);
  await expect(overlay).toHaveCount(0);
  await expect(surface).toHaveCSS("opacity", "1");
  await expect(player).toHaveAttribute("data-original", "yes");
});

test("clicking the picture or encountering blocked playback clears the interference immediately", async ({page}) => {
  await youtubeFixture(page, () => ["buffering"]);
  await page.goto("./");
  await add(page, "youtube.com/playlist?list=" + playlist);
  const player = page.locator(selectedPlayer);
  const overlay = page.locator(".youtube-interference");
  await expect(player).toHaveAttribute("data-video", "buffering");
  await expect(overlay).toBeVisible();
  await player.evaluate(el => {el.dataset.original = "yes";});
  await page.getByRole("button", {name: "Show YouTube controls"}).click();
  await expect(overlay).toHaveCount(0);
  await expect(page.getByTestId("screen").locator(".youtube-player")).toHaveCSS("filter", "none");
  await expect(page.getByRole("button", {name: "Hide YouTube controls"})).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("play-video")));
  await expect(overlay).toHaveCount(0);
  await expect(player).toHaveAttribute("data-original", "yes");
  const power = page.getByRole("button", {name: "POWER", exact: true});
  await power.click();
  await power.click();
  await expect(player).toHaveAttribute("data-video", "buffering");
  await expect(overlay).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("block-video")));
  await expect(overlay).toHaveCount(0);
  await page.getByRole("button", {name: "Play live"}).click();
  await expect(page.getByRole("button", {name: "Play live"})).toHaveCount(0);
  await expect(overlay).toHaveCount(0);
});

test.describe("YouTube player controls", () => {
  test.use({hasTouch: true});
  test("hover leaves the picture clear and deliberate interaction opens the full player", async ({page}) => {
    await youtubeFixture(page);
    await page.goto("./");
    await add(page, "@Workshop");
    const player = page.locator(selectedPlayer);
    await expect(player).toHaveAttribute("data-video", "workshop001");
    const startOffset = await player.getAttribute("data-start");
    const body = player.contentFrame().locator("body");
    await expect(body.locator("#picture")).toBeAttached();
    await body.evaluate(el => el.addEventListener("pointermove", () => el.setAttribute("data-hovered", "yes")));
    const show = page.getByRole("button", {name: "Show YouTube controls"});
    const hide = page.getByRole("button", {name: "Hide YouTube controls"});
    await show.hover();
    await expect(show.locator("span")).toHaveCSS("opacity", "0");
    await expect(body).not.toHaveAttribute("data-hovered", "yes");
    await show.click();
    await expect(hide).toBeVisible();
    expect(await player.boundingBox()).toEqual(await page.getByTestId("screen").boundingBox());
    await body.hover({position: {x: 100, y: 100}});
    await expect(body).toHaveAttribute("data-hovered", "yes");
    await menu(page).hover();
    await expect(show).toBeVisible();
    await expectFilledPicture(page, 16 / 9);
    await show.tap();
    await hide.tap();
    await show.focus();
    await page.keyboard.press("Enter");
    await expect(hide).toBeVisible();
    await hide.click();
    await expect(player).toHaveAttribute("data-start", startOffset!);
  });
});

test("an inaccessible playlist leaves the dial intact and a failed embed recovers at the next slot", async ({page}) => {
  await youtubeFixture(page);
  await page.clock.install({time: start});
  await page.goto("./");
  await add(page, "https://www.youtube.com/playlist?list=PL_private");
  await expect(page.getByRole("alert")).toContainText("private or unavailable");
  await page.getByLabel("Channel or playlist").fill("https://www.youtube.com/playlist?list=" + playlist);
  await page.getByRole("button", {name: "Add to dial"}).click();
  const player = page.locator(selectedPlayer);
  await expect(player).toHaveAttribute("data-video", "film001");
  await expect(page.locator(".channel-window")).toHaveText("07");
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
  await expect(page.locator(".channel-window")).toHaveText("07");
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
  await page.getByRole("combobox", {name: "Channel", exact: true}).selectOption({label: "07 · Workshop TV"});
  await page.getByRole("button", {name: "Watch channel 07"}).click();
  const player = page.locator(selectedPlayer);
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await page.reload();
  await expect(page.locator(".channel-window")).toHaveText("07");
  await expect(player).toHaveAttribute("data-video", "workshop001");
});

test("a daily playlist refresh picks up a new video at the next program boundary", async ({page}) => {
  let videos = ["film001", "film002"];
  await youtubeFixture(page, () => videos);
  await page.clock.install({time: start});
  await page.goto("./");
  await add(page, "https://www.youtube.com/playlist?list=" + playlist);
  const player = page.locator(selectedPlayer);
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
  await expect(page.locator(".channel-window")).toHaveText("07");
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
  await expect(page.locator(selectedPlayer)).toHaveAttribute("data-video", "film001");
  await expect(page.locator(".channel-window")).toHaveText("07");
  await expect(page.locator("iframe[data-lookup]")).toHaveCount(0);
});
