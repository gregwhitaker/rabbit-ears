import {expect, test, type Page} from "@playwright/test";
import {copyFile, mkdir, mkdtemp, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {basename, dirname, join, resolve} from "node:path";
import type {Schedule} from "../packages/schedule/src/index";

const start = Date.UTC(2025, 5, 1, 20);
const clips = resolve("apps/web/public");

async function expectPlayback(page: Page, asset: string, offset: number) {
  await expect.poll(() => page.locator("video").evaluate((video: HTMLVideoElement, {asset, offset}) =>
    !video.paused && video.readyState >= 2 && video.currentSrc.includes(asset) &&
    Math.abs(video.currentTime - offset) < 2.5, {asset, offset})).toBe(true);
}

async function menu(page: Page) {
  await page.getByRole("button", {name:"Television menu", exact:true}).click();
  return page.getByRole("dialog", {name:"Television menu"});
}

test("F toggles fullscreen once per press without interrupting text entry", async ({page}) => {
  await page.goto("/");
  const fullscreen = page.locator(":fullscreen");
  await page.getByRole("slider", {name:"Volume"}).focus();
  await page.keyboard.down("f");
  await expect(fullscreen).toHaveAttribute("aria-label", "Rabbit Ears television");
  await page.keyboard.down("f");
  await page.keyboard.up("f");

  const panel = await menu(page);
  await expect(panel.getByRole("button", {name:/Leave full screen/})).toBeVisible();
  await page.keyboard.press("Shift+F");
  await expect(fullscreen).toHaveCount(0);
  await expect(panel.getByRole("button", {name:/Full screen/})).toBeVisible();

  await panel.getByRole("button", {name:"Add YouTube channel"}).click();
  const link = page.getByRole("textbox", {name:"Channel or playlist"});
  await link.press("f");
  await expect(link).toHaveValue("f");
  await expect(fullscreen).toHaveCount(0);
});

test("the lone TV joins a live break after tuning away and starts the next show automatically", async ({page}) => {
  await page.clock.install({time: start});
  await page.goto("/");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("heading")).toHaveCount(0);
  await expectPlayback(page, "grand-canyon.mp4", 12);
  const born = await page.evaluate(() => Number(localStorage.getItem("rabbit-ears.sample-start")));
  const adStart = born + 96_000 - 11_520;
  await page.getByRole("button", {name:"Next channel", exact:true}).click();
  await expectPlayback(page, "apollo-11.mp4", 23);
  await page.clock.setSystemTime(adStart + 7_000);
  await page.getByRole("button", {name:"Previous channel", exact:true}).click();
  await expectPlayback(page, "/commercials/", 7);
  const duration = await page.locator("video").evaluate((v: HTMLVideoElement) => v.duration);
  await page.clock.setSystemTime(adStart + duration * 1000 - 1200);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowDown");
  await expectPlayback(page, "yellowstone-morning-fog.mp4", 1);
  await page.getByRole("button", {name:"POWER", exact:true}).click();
  await expect(page.locator("video")).toHaveCount(0);
  await page.clock.setSystemTime(adStart + duration * 1000 + 18_000);
  await page.getByRole("button", {name:"POWER", exact:true}).click();
  await expectPlayback(page, "yellowstone-morning-fog.mp4", 18);
  await page.reload();
  await expectPlayback(page, "yellowstone-morning-fog.mp4", 18);
});

test("the TV reads a folder in place and reopens it at the live position", async ({page, request}) => {
  const dir = await mkdtemp(join(tmpdir(), "rabbit-ears-test-"));
  try {
    await mkdir(join(dir, "Series"));
    await mkdir(join(dir, "Commercials", "1980s"), {recursive:true});
    await Promise.all([
      copyFile(join(clips, "demo/grand-canyon.mp4"), join(dir, "Feature.mp4")),
      copyFile(join(clips, "demo/apollo-11.mp4"), join(dir, "Series/Episode 2.mp4")),
      copyFile(join(clips, "demo/big-buck-bunny.mp4"), join(dir, "Series/Episode 10.mp4")),
      copyFile(join(clips, "commercials/expo-86.mp4"), join(dir, "Commercials/1980s/Local spot.mp4")),
      writeFile(join(dir, "Feature.breaks.json"), JSON.stringify({cuePointsMs:[18_000]}))
    ]);
    await page.clock.install({time: start});
    let fileChoosers = 0;
    page.on("filechooser", () => fileChoosers++);
    const posts: {url: string; body: string | null}[] = [];
    page.on("request", req => {
      if (req.method() === "POST") posts.push({url: req.url(), body: req.postData()});
    });
    await page.goto("/");
    const chooser = page.getByRole("dialog", {name:"Choose a folder"});
    const path = chooser.getByRole("textbox", {name:"Folder path"});
    await page.route("**/__rabbit_ears/folders", async route => {
      await path.fill(dir);
      await route.continue();
    }, {times: 1});
    await page.getByRole("button", {name:"Open folder", exact:true}).click();
    await expect(chooser.getByRole("button", {name:"Use this folder"})).toBeEnabled();
    await expect(path).toHaveValue(dir);
    await chooser.getByRole("button", {name:"Go", exact:true}).click();
    await chooser.getByRole("button", {name:"Series", exact:true}).click();
    await expect(path).toHaveValue(/Series$/);
    await chooser.getByRole("button", {name:"Parent folder"}).click();
    await expect(path).not.toHaveValue(/Series$/);
    await chooser.getByRole("button", {name:"Use this folder"}).click();
    await expect.poll(() => page.locator("video").getAttribute("aria-label")).toBe("Feature");
    const mediaUrl = await page.locator("video").evaluate((video: HTMLVideoElement) => video.currentSrc);
    expect(mediaUrl).toContain("/__rabbit_ears/media/");
    const range = await request.get(mediaUrl, {headers:{Range:"bytes=16-31"}});
    expect(range.status()).toBe(206);
    expect((await range.body()).length).toBe(16);
    const panel = await menu(page);
    const channel = panel.getByRole("combobox", {name:"Channel", exact:true});
    await expect(channel.locator("option")).toHaveText(["00 · Retro Weather", "01 · TV Guide", "02 · Feature", "03 · Series"]);
    await channel.selectOption({label:"01 · TV Guide"});
    await panel.getByRole("button", {name:"Watch channel 01"}).click();
    const guide = page.getByRole("region", {name:"TV Guide"});
    const series = guide.getByRole("button", {name:/^Tune to channel 03, Series\./});
    await expect(series).toContainText("Episode 2");
    await expect(series).toContainText("Episode 10");
    await guide.getByRole("button", {name:/^Tune to channel 02, Feature\./}).click();
    const stored = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("rabbit-ears-local", 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return await new Promise<{schedule:Schedule; episodes:string[]; customSpots:number}>((resolve, reject) => {
        const read = db.transaction("libraries").objectStore("libraries").get(localStorage.getItem("rabbit-ears.library")!);
        read.onsuccess = () => {
          const {catalog} = read.result;
          resolve({schedule:catalog.stations[0].timeline.current,
            episodes:catalog.stations[1].programIds.map((id:string) => catalog.media[id].title),
            customSpots:catalog.adIds.filter((id:string) => catalog.media[id].path).length});
          db.close();
        };
        read.onerror = () => reject(read.error);
      });
    });
    expect(stored.episodes).toEqual(["Episode 2","Episode 10"]);
    expect(stored.customSpots).toBe(1);
    const ad = stored.schedule.segments[1];
    expect(ad.kind).toBe("commercial");
    const adStart = stored.schedule.epochMs + ad.startMs;
    await page.clock.setSystemTime(adStart + 5500);
    await page.getByRole("button", {name:"Next channel", exact:true}).click();
    await page.getByRole("button", {name:"Previous channel", exact:true}).click();
    await expectPlayback(page, "", 5.5);
    await expect(page.locator("video")).not.toHaveAttribute("aria-label", "Feature");
    await page.clock.setSystemTime(adStart + ad.durationMs + 3000);
    await page.reload();
    await expect(page.locator("video")).toHaveAttribute("aria-label", "Feature");
    await expectPlayback(page, "/__rabbit_ears/media/", 21);
    expect(fileChoosers).toBe(0);
    await expect(page.locator('input[type=file]')).toHaveCount(0);
    expect(posts.length).toBeGreaterThan(1);
    for (const post of posts) {
      expect(post.url).toMatch(/\/__rabbit_ears\/(folders|library)$/);
      expect(Object.keys(JSON.parse(post.body!)).every(key => key === "path")).toBe(true);
    }
    const original = await page.evaluateHandle(() => document.querySelector("video")!);
    const position = await original.evaluate(v => {
      v.addEventListener("loadstart", () => { v.dataset.reloaded = "yes"; }, {once:true});
      return v.currentTime;
    });
    const rescanned = await menu(page);
    await copyFile(join(clips, "demo/apollo-11.mp4"), join(dir, "New channel.mp4"));
    await mkdir(join(dir, "Series", "Season 2"));
    await copyFile(join(clips, "demo/big-buck-bunny.mp4"), join(dir, "Series", "Season 2", "Episode 11.mp4"));
    await expect(rescanned.getByRole("combobox", {name:"Channel"}).locator("option"))
      .toHaveText(["00 · Retro Weather", "01 · TV Guide", "02 · Feature", "03 · Series", "04 · New channel"], {timeout: 12_000});
    expect(await original.evaluate(v => v.isConnected && !v.paused && !v.dataset.reloaded)).toBe(true);
    expect(await original.evaluate(v => v.currentTime)).toBeGreaterThan(position);
    await rescanned.getByRole("combobox", {name:"Channel"}).selectOption({label:"03 · Series"});
    await expect(rescanned.getByText("New rotation starts with the next program.")).toBeVisible();
  } finally { await rm(dir, {recursive:true, force:true}); }
});

test("cabinet menu contains the controls and credits without adding surrounding chrome", async ({page}) => {
  await page.setViewportSize({width:390, height:844});
  await page.addInitScript(() => {
    localStorage.setItem("rabbit-ears.all-channel-interval", JSON.stringify({id:"saved", interval:15, appliedAtMs:Date.now()}));
  });
  await page.goto("/");
  const panel = await menu(page);
  await panel.getByRole("combobox", {name:"Commercials", exact:true}).selectOption("1990");
  await expect(panel.getByText("New rotation starts with the next program.")).toBeVisible();
  await panel.getByRole("combobox", {name:"Commercials", exact:true}).selectOption("off");
  const interval = panel.getByLabel("Break interval");
  await expect(interval.locator("option:checked")).toHaveText("Every 15 seconds");
  await interval.selectOption("900");
  await expect(interval.locator("option")).toHaveText([
    "Automatic (20 min+)", "Every 30 seconds", "Every 5 minutes", "Every 15 minutes", "Every 30 minutes"
  ]);
  await panel.getByRole("button", {name:"Apply to all channels", exact:true}).click();
  await expect(panel.getByRole("button", {name:"Applied to all channels", exact:true})).toBeVisible();
  await expect(panel.getByRole("combobox", {name:"Commercials", exact:true})).toHaveValue("off");
  await page.getByRole("button", {name:"Next channel", exact:true}).click();
  await expect(panel.getByRole("combobox", {name:"Channel", exact:true}).locator("option:checked")).toHaveText("03 · Space Archive");
  await panel.getByLabel("Scanlines").uncheck();
  const credits = panel.getByRole("button", {name:"Media credits"});
  await credits.click();
  await expect(page.getByRole("heading", {name:"IKEA Catalogue · 1990s"})).toBeVisible();
  await page.getByRole("button", {name:"Back to menu"}).click();
  await expect(credits).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", {name:"Media credits"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", {name:"Television menu", exact:true})).toBeFocused();
  await expect(page.getByRole("heading")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test.describe("phone cabinet", () => {
  test.use({viewport: {width: 320, height: 568}, hasTouch: true, isMobile: true});

  test("the menu stays usable through rotation and the hardware fits in both orientations", async ({page}) => {
    await page.goto("/");
    await page.getByRole("button", {name: "Television menu", exact: true}).tap();
    const dialog = page.getByRole("dialog", {name: "Television menu"});
    const channel = dialog.getByRole("combobox", {name: "Channel", exact: true});
    await channel.selectOption({label: "03 · Space Archive"});

    for (const viewport of [{width: 320, height: 568}, {width: 568, height: 320}]) {
      await page.setViewportSize(viewport);
      await expect(dialog.getByRole("button", {name: "Close menu"})).toBeInViewport({ratio: 1});
      const screen = (await dialog.boundingBox())!;
      const panel = (await page.locator(".hardware").boundingBox())!;
      if (viewport.width < viewport.height) expect(panel.y).toBeGreaterThanOrEqual(screen.y + screen.height);
      else expect(panel.x).toBeGreaterThanOrEqual(screen.x + screen.width);

      const controls = await page.locator(".hardware :is(button, input)").evaluateAll(elements =>
        elements.map(el => el.getBoundingClientRect().toJSON()));
      for (const control of controls) {
        expect(control.width).toBeGreaterThanOrEqual(44);
        expect(control.height).toBeGreaterThanOrEqual(44);
        expect(control.right).toBeLessThanOrEqual(viewport.width);
        expect(control.bottom).toBeLessThanOrEqual(viewport.height);
      }
      expect(await dialog.locator(".menu-body").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await dialog.getByRole("button", {name: "Watch channel 03"}).tap();
    await expect(page.locator(".channel-window")).toHaveText("03");
  });
});

test("canceling a folder choice preserves playback and foreign origins cannot open local directories", async ({page, request}) => {
  await page.goto("/");
  await page.getByRole("button", {name:"Open folder", exact:true}).click();
  const chooser = page.getByRole("dialog", {name:"Choose a folder"});
  await expect(chooser.getByRole("button", {name:"Use this folder"})).toBeEnabled();
  await chooser.getByRole("textbox", {name:"Folder path"}).fill(join(tmpdir(), "rabbit-ears-missing-" + Date.now()));
  await chooser.getByRole("button", {name:"Go", exact:true}).click();
  await expect(chooser.getByRole("alert")).toContainText("couldn’t be found");
  await page.keyboard.press("Escape");
  await expect(chooser).toHaveCount(0);
  await expect(page.locator("video")).toHaveAttribute("aria-label", "Above the Grand Canyon");
  const forbidden = await request.post("/__rabbit_ears/folders", {data: {path: dirname(clips)}, headers:{Origin:"https://example.org"}});
  expect(forbidden.status()).toBe(403);
});

test("folder reads stay off the picture and folder errors appear in the menu", async ({page}) => {
  await page.addInitScript(() => localStorage.setItem("rabbit-ears.library", "sample"));
  await page.goto("/");
  await page.getByRole("button", {name:"Open folder", exact:true}).click();
  const chooser = page.getByRole("dialog", {name:"Choose a folder"});
  let toastsDuringRead: number | undefined;
  await page.route("**/__rabbit_ears/library", async route => {
    await expect(chooser).toBeHidden();
    toastsDuringRead = await page.locator(".screen-notice").count();
    await route.fulfill({status:403, json:{error:"Permission denied."}});
  });
  await chooser.getByRole("button", {name:"Use this folder"}).click();
  const error = "Could not open this folder. Permission denied.";
  await expect((await menu(page)).getByRole("alert")).toHaveText(error);
  expect(toastsDuringRead).toBe(0);
  await page.keyboard.press("Escape");
  await expect(page.getByText(error, {exact:true})).toBeHidden();
});

test("a configured startup folder plays straight from disk in the production build", async ({page}) => {
  await page.goto("http://127.0.0.1:4176");
  const video = page.locator("video");
  await expect(video).toHaveAttribute("aria-label", "apollo-11");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) =>
    v.currentSrc.includes("/__rabbit_ears/media/") && !v.paused && v.currentTime > 0)).toBe(true);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const panel = await menu(page);
  await expect(panel.getByRole("combobox", {name:"Channel"}).locator("option"))
    .toHaveText(["00 · Retro Weather", "01 · TV Guide", "02 · apollo-11", "03 · big-buck-bunny", "04 · caminandes-gran-dillama",
      "05 · grand-canyon", "06 · hammer-feather-drop", "07 · yellowstone-morning-fog"]);
  await panel.getByRole("combobox", {name:"Channel"}).selectOption({label:"05 · grand-canyon"});
  await panel.getByRole("button", {name:"Watch channel 05"}).click();
  await menu(page);
  await panel.getByRole("button", {name:"Sample channels", exact:true}).click();
  await expect(video).toHaveAttribute("aria-label", "Above the Grand Canyon");
  await menu(page);
  await panel.getByRole("button", {name:"My video channels", exact:true}).click();
  await expect(video).toHaveAttribute("aria-label", "grand-canyon");
  await page.reload();
  await expect(video).toHaveAttribute("aria-label", "grand-canyon");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentSrc.includes("/__rabbit_ears/media/") && !v.paused)).toBe(true);
});

test("the menu returns from sample channels to the selected video folder after a reload", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button", {name:"Open folder", exact:true}).click();
  const chooser = page.getByRole("dialog", {name:"Choose a folder"});
  const useFolder = chooser.getByRole("button", {name:"Use this folder"});
  await expect(useFolder).toBeEnabled();
  await chooser.getByLabel("Folder path").fill(join(clips, "demo"));
  await useFolder.click();

  const video = page.locator("video");
  await expect(video).toHaveAttribute("aria-label", "apollo-11");
  const panel = await menu(page);
  const channel = panel.getByRole("combobox", {name:"Channel", exact:true});
  await channel.selectOption({label:"03 · big-buck-bunny"});
  await panel.getByRole("button", {name:"Watch channel 03"}).click();
  await menu(page);
  await panel.getByRole("button", {name:"Sample channels", exact:true}).click();
  await expect(video).toHaveAttribute("aria-label", "Above the Grand Canyon");
  await menu(page);
  await channel.selectOption({label:"03 · Space Archive"});
  await panel.getByRole("button", {name:"Watch channel 03"}).click();
  await page.reload();
  await expect(video).toHaveAttribute("aria-label", "The Eagle Has Landed");
  await menu(page);
  await panel.getByRole("button", {name:"My video channels", exact:true}).click();
  await expect(video).toHaveAttribute("aria-label", "big-buck-bunny");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) =>
    v.currentSrc.includes("/__rabbit_ears/media/") && !v.paused)).toBe(true);
  await expect(chooser).toHaveCount(0);
});

test("the TV menu spaces breaks in a short disk video and remembers the interval per channel", async ({page}) => {
  await page.clock.install({time: start});
  await page.goto("http://127.0.0.1:4176");
  const video = page.locator("video");
  await expect(video).toHaveAttribute("aria-label", "apollo-11");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);
  const panel = await menu(page);
  const interval = panel.getByLabel("Break interval");
  await expect(interval).toHaveValue("auto");
  const position = await video.evaluate((v: HTMLVideoElement) => {
    v.addEventListener("loadstart", () => { v.dataset.reloaded = "yes"; }, {once: true});
    return v.currentTime;
  });
  await interval.selectOption({label: "Every 30 seconds"});
  await expectPlayback(page, "/__rabbit_ears/media/", position);
  expect(await video.getAttribute("data-reloaded")).toBeNull();

  const programTime = await video.evaluate((v: HTMLVideoElement) => v.currentTime);
  const nextCut = (Math.floor(programTime / 30) + 1) * 30;
  await page.clock.fastForward(Math.round((nextCut - programTime) * 1000) + 1500);
  await expectPlayback(page, "/commercials/", 1.5);
  const commercial = await video.evaluate((v: HTMLVideoElement) => v.currentSrc);
  await interval.selectOption({label: "Every 5 minutes"});
  await expect(panel.getByText("New interval starts after this break.")).toBeVisible();
  await page.reload();
  await expectPlayback(page, commercial, 2);
  const remaining = await video.evaluate((v: HTMLVideoElement) => (v.duration - v.currentTime) * 1000);
  await page.clock.fastForward(Math.round(remaining) + 1200);
  await expectPlayback(page, "/__rabbit_ears/media/", nextCut + 1.2);
  await expect(video).toHaveAttribute("aria-label", "apollo-11");
  const restored = await menu(page);
  await expect(restored.getByLabel("Break interval")).toHaveValue("300");
  await restored.getByRole("combobox", {name:"Channel", exact:true}).selectOption({label:"03 · big-buck-bunny"});
  await expect(restored.getByLabel("Break interval")).toHaveValue("auto");
  await restored.getByRole("button", {name:"Close menu"}).click();
  await expect(video).toHaveAttribute("aria-label", "apollo-11");
});

test("one menu action updates every station and still allows individual intervals", async ({page}) => {
  await page.clock.install({time: start});
  await page.goto("http://127.0.0.1:4176");
  const video = page.locator("video");
  await expect(video).toHaveAttribute("aria-label", "apollo-11");
  const panel = await menu(page);
  const channel = panel.getByRole("combobox", {name:"Channel", exact:true});
  const interval = panel.getByLabel("Break interval");
  await channel.selectOption({label:"03 · big-buck-bunny"});
  await expect(panel).toBeVisible();
  await expect(page.locator(".channel-window")).toHaveText("02");
  await expect(video).toHaveAttribute("aria-label", "apollo-11");
  const commercials = panel.getByRole("combobox", {name:"Commercials", exact:true});
  await commercials.selectOption("1980");
  await interval.selectOption("300");
  await channel.selectOption({label:"02 · apollo-11"});
  await expect(commercials).toHaveValue("mixed");
  await expect(interval).toHaveValue("auto");
  await interval.selectOption("30");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);
  const position = await video.evaluate((v: HTMLVideoElement) => {
    v.addEventListener("loadstart", () => { v.dataset.reloaded = "yes"; }, {once:true});
    return v.currentTime;
  });
  await panel.getByRole("button", {name:"Apply to all channels", exact:true}).click();
  await expectPlayback(page, "/__rabbit_ears/media/", position);
  expect(await video.getAttribute("data-reloaded")).toBeNull();
  await page.reload();
  await expect(video).toHaveAttribute("aria-label", "apollo-11");
  await menu(page);
  await expect(interval).toHaveValue("30");
  await channel.selectOption({label:"03 · big-buck-bunny"});
  await expect(interval).toHaveValue("30");
  await expect(commercials).toHaveValue("1980");
  await interval.selectOption("900");
  await channel.selectOption({label:"05 · grand-canyon"});
  await expect(interval).toHaveValue("30");
  await panel.getByRole("button", {name:"Apply to all channels", exact:true}).click();
  await channel.selectOption({label:"03 · big-buck-bunny"});
  await expect(interval).toHaveValue("30");
});

test("an initially empty startup folder picks up its first video and later additions", async ({page}) => {
  // The test server uses the tests directory as its isolated startup library.
  const dir = await mkdtemp(join(resolve("tests"), "watch-"));
  const first = join(dir, "First broadcast.mp4");
  try {
    const watching = page.waitForResponse(r => r.url().includes("/__rabbit_ears/watch/") && r.status() === 200);
    await page.goto("/");
    await watching;
    await expect(page.locator("video")).toHaveAttribute("aria-label", "Above the Grand Canyon");
    const samples = await menu(page);
    await samples.getByLabel("Break interval").selectOption("300");
    await samples.getByRole("button", {name:"Apply to all channels", exact:true}).click();
    await samples.getByRole("button", {name:"Close menu"}).click();
    await copyFile(join(clips, "demo/grand-canyon.mp4"), first);
    await expect(page.locator("video")).toHaveAttribute("aria-label", "First broadcast", {timeout: 12_000});
    const panel = await menu(page);
    await expect(panel.getByRole("combobox", {name:"Channel"}).locator("option")).toHaveText(["00 · Retro Weather", "01 · TV Guide", "02 · " + basename(dir)]);
    await expect(panel.getByLabel("Break interval")).toHaveValue("300");
    await panel.getByLabel("Break interval").selectOption("900");
    await panel.getByRole("button", {name:"Apply to all channels", exact:true}).click();
    await panel.getByRole("button", {name:"Close menu"}).click();
    await rm(first);
    await expect(page.locator("video")).toHaveAttribute("aria-label", "Above the Grand Canyon", {timeout: 12_000});
    const fallback = await menu(page);
    await expect(fallback.getByLabel("Break interval")).toHaveValue("900");
    await fallback.getByRole("button", {name:"Rescan folder"}).click();
    await expect(page.locator(".screen-notice")).toHaveCount(0);
    await copyFile(join(clips, "demo/apollo-11.mp4"), join(dir, "Second broadcast.mp4"));
    await expect(page.locator("video")).toHaveAttribute("aria-label", "Second broadcast", {timeout: 12_000});
  } finally { await rm(dir, {recursive:true, force:true}); }
});

test("a dropped 22-minute episode airs a midpoint commercial and resumes at minute 11", async ({page}) => {
  const dir = await mkdtemp(join(resolve("tests"), "auto-breaks-"));
  try {
    await page.clock.install({time: start});
    await page.goto("/");
    // The fixture is a 22-minute silent color frame. Only the copied MP4 enters the watched lineup.
    await copyFile(resolve("tests/fixtures/22-minute-episode.mp4.fixture"), join(dir, "Evening show.mp4"));
    const video = page.locator("video");
    await expect(video).toHaveAttribute("aria-label", "Evening show", {timeout: 12_000});
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) =>
      !v.paused && v.duration === 1320 && v.currentTime > 0 && v.currentTime < 660)).toBe(true);
    const untilBreak = await video.evaluate((v: HTMLVideoElement) => (660 - v.currentTime) * 1000);
    await page.clock.fastForward(Math.round(untilBreak) + 2000);
    await expectPlayback(page, "/commercials/", 2);
    const remainingAd = await video.evaluate((v: HTMLVideoElement) => (v.duration - v.currentTime) * 1000);
    await page.clock.fastForward(Math.round(remainingAd) + 2000);
    await expectPlayback(page, "/__rabbit_ears/media/", 662);
    await expect(video).toHaveAttribute("aria-label", "Evening show");
  } finally { await rm(dir, {recursive:true, force:true}); }
});

test("an audible TV silences its player on hide and page exit, then rejoins live", async ({page}) => {
  await page.clock.install({time: start});
  await page.goto("/");
  await expectPlayback(page, "grand-canyon.mp4", 12);
  await page.getByRole("button", {name:"Unmute", exact:true}).click();
  const video = page.locator("video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && !v.muted)).toBe(true);
  const stopped = await page.evaluate(() => {
    const v = document.querySelector("video")!;
    Object.defineProperty(document, "hidden", {configurable: true, value: true});
    document.dispatchEvent(new Event("visibilitychange"));
    return v.paused && v.muted;
  });
  expect(stopped).toBe(true);
  await page.clock.fastForward(90_000);
  await expect(video).toHaveCount(0);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expectPlayback(page, "/commercials/", 5.5);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(false);
  await page.evaluate(() => {
    const v = document.querySelector("video")!;
    window.addEventListener("pagehide", () => sessionStorage.setItem("audio-at-exit", JSON.stringify([v.paused, v.muted])), {once:true});
  });
  await page.goto("about:blank");
  await page.goBack();
  expect(await page.evaluate(() => sessionStorage.getItem("audio-at-exit"))).toBe("[true,true]");
});
