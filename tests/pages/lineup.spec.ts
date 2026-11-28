import {expect, test} from "@playwright/test";
import {copyFile, mkdir} from "node:fs/promises";
import {join, resolve} from "node:path";
import {isDefaultUploadsLookup} from "./defaultUploads";

test("the Pages site plays the bundled channels and breaks under the repository path", async ({page, baseURL}) => {
  const site = new URL("./", baseURL);
  // Cartoon Club pre-tunes the neighboring YouTube station while its own film plays.
  const playerAPI = "https://www.youtube.com/iframe_api";
  await page.route(playerAPI, route => route.abort());
  await page.route(isDefaultUploadsLookup, route => route.abort());
  const unexpectedRequests: string[] = [];
  page.on("request", request => {
    const url = request.url();
    if (url.startsWith("http") && !url.startsWith(site.href) && url !== playerAPI && !isDefaultUploadsLookup(new URL(url))) {
      unexpectedRequests.push(url);
    }
  });
  await page.clock.install();
  await page.goto("./");
  const video = page.locator("video");
  const playing = () => video.evaluate((v: HTMLVideoElement) => !v.paused && v.readyState >= v.HAVE_CURRENT_DATA);
  const next = page.getByRole("button", {name: "Next channel", exact: true});
  const channels = ["grand-canyon", "apollo-11", "big-buck-bunny"];
  for (const [index, name] of channels.entries()) {
    if (index > 0) await next.click();
    await expect(video).toHaveJSProperty("currentSrc", new URL("demo/" + name + ".mp4", site).href);
    await expect(video).toHaveJSProperty("poster", new URL("demo/" + name + ".jpg", site).href);
    await expect.poll(playing).toBe(true);
  }

  const remainingMs = await video.evaluate((v: HTMLVideoElement) => (v.duration - v.currentTime) * 1000);
  await page.clock.fastForward(Math.ceil(remainingMs) + 1000);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentSrc))
    .toContain(new URL("commercials/", site).href);
  await expect.poll(playing).toBe(true);

  await page.keyboard.type("01");
  const guide = page.getByRole("region", {name: "TV Guide"});
  const listings = guide.getByRole("button", {name: /^Tune to channel /});
  const upcoming = ["yellowstone-morning-fog", "hammer-feather-drop", "caminandes-gran-dillama"];
  const originals = ["Above the Grand Canyon", "The Eagle Has Landed", "Big Buck Bunny"];
  await expect(listings).toHaveCount(6);
  const starts = await listings.locator(".guide-next time").evaluateAll(times =>
    times.map(time => Date.parse(time.getAttribute("datetime")!)));
  for (const [index, name] of upcoming.entries()) {
    await page.clock.setSystemTime(starts[index] + 2500);
    await listings.nth(index).click();
    await expect(video).toHaveJSProperty("currentSrc", new URL("demo/" + name + ".mp4", site).href);
    await expect(video).toHaveJSProperty("poster", new URL("demo/" + name + ".jpg", site).href);
    await expect.poll(playing).toBe(true);
    await page.keyboard.type("01");
    await expect(listings.nth(index).locator(".guide-next strong")).toHaveText(originals[index]);
  }
  expect(unexpectedRequests).toEqual([]);
});

test("the cabinet folder key plays a directory selection without a native directory handle", async ({page}, info) => {
  const movies = info.outputPath("Movies");
  const holiday = join(movies, "Family", "Holiday");
  await mkdir(holiday, {recursive: true});
  await copyFile(resolve("apps/web/public/demo/apollo-11.mp4"), join(holiday, "Beach trip.mp4"));
  await page.addInitScript(() => Object.defineProperty(window, "showDirectoryPicker", {value: undefined}));
  await page.goto("./");
  async function pick(button: string) {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", {name: button, exact: true}).click();
    await (await chooser).setFiles(movies);
  }
  await pick("Open folder");
  const video = page.locator("video");
  await expect(video).toHaveAttribute("aria-label", "Beach trip");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentSrc.startsWith("blob:"))).toBe(true);
  const menu = page.getByRole("button", {name: "Television menu", exact: true});
  await menu.click();
  await expect(page.getByLabel("Channel", {exact: true}).locator("option:checked")).toHaveText("02 · Family");
  await page.getByRole("button", {name: "Sample channels"}).click();
  await menu.click();
  await page.getByRole("button", {name: "My video channels"}).click();
  await expect(video).toHaveAttribute("aria-label", "Beach trip");
  await page.reload();
  await expect(page.getByText("Reconnect your folder")).toBeVisible();
  await pick("Choose folder");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentSrc.startsWith("blob:"))).toBe(true);
});

test("a blocked native picker opens a usable folder chooser on the TV", async ({page}) => {
  await page.addInitScript(() => Object.defineProperty(window, "showDirectoryPicker", {value: async () => {
    throw new DOMException("Picker blocked", "SecurityError");
  }}));
  await page.goto("./");
  await page.getByRole("button", {name: "Open folder"}).click();
  const dialog = page.getByRole("dialog", {name: "Choose a folder"});
  await expect(dialog.getByRole("alert")).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await dialog.getByRole("button", {name: "Choose video folder"}).click();
  await (await chooser).setFiles(resolve("tests/fixtures"));
  await expect(dialog.getByRole("alert")).toContainText("no playable video channels");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("video")).toHaveAttribute("aria-label", "Above the Grand Canyon");
});

test("the Pages menu reopens a saved video folder from an older sample session", async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", {value: async () => {
      sessionStorage.setItem("folder-picks", String(Number(sessionStorage.getItem("folder-picks")) + 1));
      const root = await navigator.storage.getDirectory();
      return root.getDirectoryHandle("My videos");
    }});
  });
  await page.goto("./");
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle("My videos", {create:true});
    const file = await folder.getFileHandle("Home movie.mp4", {create:true});
    const writer = await file.createWritable();
    await writer.write(await (await fetch("demo/apollo-11.mp4")).blob());
    await writer.close();
  });
  const menu = page.getByRole("button", {name:"Television menu", exact:true});
  const myVideos = page.getByRole("button", {name:"My video channels", exact:true});
  const video = page.locator("video");
  await menu.click();
  await myVideos.click();
  await expect(video).toHaveAttribute("aria-label", "Home movie");
  await menu.click();
  await page.getByRole("button", {name:"Sample channels", exact:true}).click();
  await expect(video).toHaveAttribute("aria-label", "Above the Grand Canyon");
  await page.evaluate(() => localStorage.removeItem("rabbit-ears.video-library"));
  await page.reload();
  await menu.click();
  await myVideos.click();
  await expect(video).toHaveAttribute("aria-label", "Home movie");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentSrc.startsWith("blob:") && !v.paused)).toBe(true);
  expect(await page.evaluate(() => sessionStorage.getItem("folder-picks"))).toBe("1");
});
