import {expect, test} from "@playwright/test";

test("the Pages site plays the bundled channels and breaks under the repository path", async ({page, baseURL}) => {
  const site = new URL("./", baseURL);
  const unexpectedRequests: string[] = [];
  page.on("request", request => {
    const url = request.url();
    if (url.startsWith("http") && !url.startsWith(site.href)) unexpectedRequests.push(url);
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
  expect(unexpectedRequests).toEqual([]);
});
