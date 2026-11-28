import {expect, test, type Page} from "@playwright/test";

const channel = "UC" + "c".repeat(22);
const uploads = "UU" + channel.slice(2);
const playlist = "PL_series";
const start = Date.UTC(2025, 5, 1, 20);
const menu = (page: Page) => page.getByRole("button", {name: "Television menu", exact: true});
const videoSizes: Record<string, [number, number]> = {workshop001: [1920, 1080], film001: [1440, 1080], film002: [720, 1280]};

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
    const videoId = url.searchParams.get("v");
    if (videoId) {
      const [width, height] = videoSizes[videoId] ?? [1920, 1080];
      await route.fulfill({json: {width, height}});
      return;
    }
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
        if (options.videoId) this.frame.dataset.poster = options.videoId;
        this.frame.dataset.autoplay = options.playerVars.autoplay;
        this.ended = () => this.events.onStateChange({data: 0});
        this.error = () => this.events.onError({data: 101});
        this.blocked = () => this.events.onAutoplayBlocked();
        this.playing = () => this.events.onStateChange({data: 1});
        window.addEventListener("finish-video", this.ended);
        window.addEventListener("fail-video", this.error);
        window.addEventListener("block-video", this.blocked);
        window.addEventListener("play-video", this.playing);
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
        window.removeEventListener("play-video", this.playing);
      }
      loadVideoById({videoId, startSeconds}) {
        if (this.ids) throw new Error("Discovery attempted playback");
        this.frame.dataset.video = videoId;
        this.frame.dataset.start = startSeconds;
        const [w,h] = (${JSON.stringify(videoSizes)})[videoId] || [1920,1080];
        this.frame.srcdoc = '<style>html,body,svg{margin:0;width:100%;height:100%;display:block;background:black}</style>' +
          '<svg viewBox="0 0 '+w+' '+h+'"><rect id="picture" width="'+w+'" height="'+h+'" fill="teal"/></svg>';
        if (videoId === "buffering") this.events.onStateChange({data: 3});
        else this.playing();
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
  const picture = page.frameLocator(".youtube-player iframe").locator("#picture");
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
  await add(page, "@Workshop");
  const dial = page.locator(".channel-window");
  const player = page.locator(".youtube-player iframe");
  await expect(dial).toHaveText("05");
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await expect(player).toHaveAttribute("data-muted", "true");
  await page.getByRole("button", {name: "Unmute", exact: true}).click();
  await expect(player).toHaveAttribute("data-muted", "false");
  await expect(page.locator("video, .station-id")).toHaveCount(0);
  await add(page, "https://www.youtube.com/channel/" + channel);
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await expect(dial).toHaveText("05");
  expect(lookups.filter(call => call === "feed")).toHaveLength(1);

  await add(page, "https://www.youtube.com/watch?v=film001&list=" + playlist);
  await expect(dial).toHaveText("06");
  await expect(player).toHaveAttribute("data-video", "film001");
  await expectFilledPicture(page, 4 / 3);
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
  await expectFilledPicture(page, 9 / 16);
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
  const player = page.locator(".youtube-player iframe");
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
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(panel!.x);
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

test("either neighbor can use one idle YouTube player, including across the end of the dial", async ({page}) => {
  await youtubeFixture(page);
  await page.route("https://api.open-meteo.com/**", route => route.abort());
  await page.goto("./");
  await add(page, "@Workshop");
  const player = page.locator(".youtube-player iframe");
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await add(page, "youtube.com/playlist?list=" + playlist);
  await expect(player).toHaveAttribute("data-video", /film/);
  const dial = page.locator(".channel-window");
  const forward = page.getByRole("button", {name: "Next channel", exact: true});
  const back = page.getByRole("button", {name: "Previous channel", exact: true});
  async function checkStandby() {
    await expect(player).toHaveAttribute("data-muted", "true");
    await expect(player).toHaveAttribute("data-autoplay", "0");
    await expect(player).not.toHaveAttribute("data-video", /.+/);
    await expect(player).not.toHaveAttribute("data-poster", /.+/);
    await expect(player).toBeHidden();
    await player.evaluate(el => {el.dataset.standby = "yes";});
  }
  await forward.click();
  await expect(dial).toHaveText("00");
  await checkStandby();
  await back.click();
  await expect(player).toHaveAttribute("data-standby", "yes");
  await expect(player).toHaveAttribute("data-video", /film/);
  await page.keyboard.type("04");
  await expect(dial).toHaveText("04");
  await checkStandby();
  await forward.click();
  await expect(player).toHaveAttribute("data-standby", "yes");
  await expect(player).toHaveAttribute("data-video", "workshop001");
  await page.keyboard.type("03");
  await expect(dial).toHaveText("03");
  await expect(player).toHaveCount(0);
});

test("YouTube plays beneath the tuning snow before the clear picture comes through", async ({page}) => {
  await youtubeFixture(page, () => ["buffering"]);
  await page.clock.install({time: start});
  await page.goto("./");
  await add(page, "youtube.com/playlist?list=" + playlist);
  const view = page.locator(".youtube-view");
  const player = view.locator("iframe");
  const snow = view.locator(".youtube-snow");
  await expect(player).toHaveAttribute("data-video", "buffering");
  await expect(player).not.toHaveAttribute("data-poster", /.+/);
  await expect(view).toHaveAttribute("aria-busy", "true");
  await expect(player).toBeVisible();
  expect(await snow.boundingBox()).toEqual(await view.boundingBox());
  await expect(snow).toHaveCSS("pointer-events", "none");
  const layers = await view.evaluate(el => {
    const z = (selector: string) => Number(getComputedStyle(el.querySelector(selector)!).zIndex);
    return [z(".youtube-player"), z(".youtube-snow"), z(".youtube-controls")];
  });
  expect(layers[0]).toBeLessThan(layers[1]);
  expect(layers[1]).toBeLessThan(layers[2]);
  const grain = () => snow.evaluate(el => {
    const style = getComputedStyle(el, "::after");
    return {texture: style.backgroundImage, motion: style.animationName};
  });
  expect(await grain()).toEqual({texture: expect.stringContaining("tuning-snow"), motion: "tuner-snow"});
  await page.emulateMedia({reducedMotion: "reduce"});
  expect((await grain()).motion).toBe("none");
  await player.evaluate(el => {el.dataset.original = "yes";});
  await page.clock.fastForward(11_000);
  await expect(snow).toHaveClass(/tuning/);
  await expect(page.getByRole("button", {name: "Play live"})).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("play-video")));
  await expect(view).toHaveAttribute("aria-busy", "false");
  await expect(page.getByRole("button", {name: "Play live"})).toHaveCount(0);
  await expect(snow).toHaveClass(/receiving/);
  // At mid-fade the moving picture should show through, but a bright pause
  // symbol in the center must still be completely covered by the grain.
  await snow.evaluate(el => {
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
  expect((await sample(.5)).equals(center)).toBe(true);
  expect((await sample(.2)).equals(side)).toBe(false);
  await page.clock.fastForward(2600);
  await expect(snow).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("play-video")));
  await page.clock.fastForward(2500);
  await expect(snow).toHaveCount(0);
  await expect(player).toHaveAttribute("data-original", "yes");
});

test("clicking the picture or encountering blocked playback clears the tuning snow immediately", async ({page}) => {
  await youtubeFixture(page, () => ["buffering"]);
  await page.goto("./");
  await add(page, "youtube.com/playlist?list=" + playlist);
  const player = page.locator(".youtube-player iframe");
  const snow = page.locator(".youtube-snow");
  await expect(player).toHaveAttribute("data-video", "buffering");
  await expect(snow).toBeVisible();
  await player.evaluate(el => {el.dataset.original = "yes";});
  await page.getByRole("button", {name: "Show YouTube controls"}).click();
  await expect(snow).toHaveCount(0);
  await expect(page.getByRole("button", {name: "Hide YouTube controls"})).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("play-video")));
  await expect(snow).toHaveCount(0);
  await expect(player).toHaveAttribute("data-original", "yes");
  const power = page.getByRole("button", {name: "POWER", exact: true});
  await power.click();
  await power.click();
  await expect(player).toHaveAttribute("data-video", "buffering");
  await expect(snow).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("block-video")));
  await expect(snow).toHaveCount(0);
  await page.getByRole("button", {name: "Play live"}).click();
  await expect(page.getByRole("button", {name: "Play live"})).toHaveCount(0);
  await expect(snow).toHaveCount(0);
});

test.describe("YouTube player controls", () => {
  test.use({hasTouch: true});
  test("hover leaves the picture clear and deliberate interaction opens the full player", async ({page}) => {
    await youtubeFixture(page);
    await page.goto("./");
    await add(page, "@Workshop");
    const player = page.locator(".youtube-player iframe");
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
