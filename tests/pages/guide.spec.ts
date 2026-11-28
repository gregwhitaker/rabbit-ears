import {expect, test} from "@playwright/test";
import {isDefaultUploadsLookup} from "./defaultUploads";

test("channel 01 follows the live schedule and tunes a listing at its actual broadcast position", async ({page}) => {
  await page.route(isDefaultUploadsLookup, route => route.abort());
  await page.emulateMedia({reducedMotion: "reduce"});
  await page.clock.install({time: new Date("2025-06-01T20:00:00Z")});
  await page.goto("./");
  const guide = page.getByRole("region", {name: "TV Guide"});
  const previous = page.getByRole("button", {name: "Previous channel", exact: true});
  const next = page.getByRole("button", {name: "Next channel", exact: true});
  await previous.click();
  await expect(page.locator(".channel-window")).toHaveText("01");
  const channels = guide.getByRole("button", {name: /^Tune to channel /});
  await expect(channels.locator(".guide-station > span")).toHaveText([
    "National Parks", "Space Archive", "Cartoon Club", "Cleetus McFarland", "SmarterEveryDay", "Retro Weather"
  ]);
  await expect(channels.locator(".guide-current strong")).toHaveText(["Above the Grand Canyon", "The Eagle Has Landed",
    "Big Buck Bunny", /Abandoned Racetrack/, /Backwards Brain Bicycle/, "Current Conditions"]);
  await expect(channels.locator(".guide-next strong")).toHaveText(["Yellowstone Morning Fog", "Apollo 15 Hammer-Feather Drop",
    "Caminandes: Gran Dillama", /Oval Track Battle/, /Why Do Spinning Things/, "Hourly Forecast"]);
  await expect(guide.locator("video")).toBeVisible();

  await page.clock.fastForward(90_000);
  await expect(guide.locator(".guide-listings")).toHaveJSProperty("scrollTop", 0);
  const parks = guide.getByRole("button", {name: /^Tune to channel 02, National Parks\./});
  await expect(parks).toContainText("Commercial break");
  const title = await parks.locator(".guide-slot strong").first().innerText();
  await parks.click();
  const video = page.locator("video");
  await expect(guide).toHaveCount(0);
  await expect(video).toHaveAttribute("aria-label", title);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) =>
    !v.paused && v.currentSrc.includes("/commercials/") && v.currentTime > 5)).toBe(true);

  await page.keyboard.type("01");
  await expect(guide).toBeVisible();
  await page.reload();
  await expect(guide).toBeVisible();
  await page.getByRole("button", {name: "Television menu", exact: true}).click();
  const menu = page.getByRole("dialog");
  await expect(menu.getByRole("combobox", {name: "Channel", exact: true}).locator("option:checked")).toHaveText("01 · TV Guide");
  await expect(menu.getByLabel("Break interval")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.route("https://api.open-meteo.com/**", route => route.abort());
  await previous.click();
  await expect(page.locator(".channel-window")).toHaveText("00");
  await next.click();
  await expect(guide).toBeVisible();
  await page.getByRole("button", {name: "POWER", exact: true}).click();
  await expect(guide).toHaveCount(0);
  await expect(video).toHaveCount(0);
});

test("the listings crawl continuously through the wrap on a small screen and hold for selection", async ({page}) => {
  // Keep the starter lineup in place while measuring one complete scroll cycle.
  await page.route(isDefaultUploadsLookup, () => page.waitForEvent("close"));
  await page.setViewportSize({width: 390, height: 844});
  await page.clock.install({time: new Date("2025-06-01T20:00:00Z")});
  await page.clock.pauseAt(new Date("2025-06-01T20:00:01Z"));
  await page.goto("./");
  await page.getByRole("button", {name: "Previous channel", exact: true}).click();
  const guide = page.getByRole("region", {name: "TV Guide"});
  await expect(guide.getByRole("button", {name: /^Tune to channel /})).toHaveCount(6);
  await expect(guide.locator(".guide-network")).toHaveText("National Parks");
  await page.mouse.move(0, 0);
  await page.clock.runFor(100);
  const grid = guide.locator(".guide-listings");
  const position = () => grid.evaluate(el => el.scrollTop);
  const row = grid.locator("button").first();
  const cycle = await grid.locator(".guide-repeat .guide-row").first().evaluate(el => (el as HTMLElement).offsetTop);
  const rowHeight = await row.evaluate(el => el.getBoundingClientRect().height);
  const band = guide.locator(".guide-band");
  const bandAtStart = await band.boundingBox();
  let previous = await position();
  let wrapped = false;
  const cycleMs = cycle / rowHeight * 6500;
  for (let step = 0; step <= Math.ceil(cycleMs / 1500); step++) {
    await page.clock.fastForward(1500);
    const current = await position();
    const travelled = (current - previous + cycle) % cycle;
    expect(travelled).toBeGreaterThan(0);
    expect(travelled).toBeLessThan(rowHeight / 2);
    if (current < previous) wrapped = true;
    previous = current;
  }
  expect(wrapped).toBe(true);
  expect(await band.boundingBox()).toEqual(bandAtStart);
  const space = guide.getByRole("button", {name: /^Tune to channel 03,/});
  await space.hover();
  const held = await position();
  await page.clock.fastForward(3000);
  expect(await position()).toBe(held);
  await page.clock.fastForward(5000);
  expect(await position()).not.toBe(held);
  await space.focus();
  await page.mouse.move(0, 0);
  const focusedAt = await position();
  await page.clock.fastForward(9000);
  expect(await position()).toBe(focusedAt);
  await expect(guide.locator(".guide-network")).toHaveText("Space Archive");
  await page.keyboard.press("Escape");
  await page.clock.fastForward(1200);
  expect(await position()).not.toBe(focusedAt);
  await space.focus();
  await page.keyboard.press("ArrowDown");
  const cartoon = guide.getByRole("button", {name: /^Tune to channel 04,/});
  await expect(cartoon).toBeFocused();
  const cartoonTitle = await cartoon.locator(".guide-current strong").innerText();
  await page.keyboard.press("Enter");
  await expect(guide).toHaveCount(0);
  await expect(page.locator(".channel-window")).toHaveText("04");
  await expect(page.locator("video")).toHaveAttribute("aria-label", cartoonTitle);

  await page.keyboard.type("01");
  await page.clock.runFor(500);
  await expect(guide).toBeVisible();
  await page.clock.runFor(64);
  await page.clock.fastForward(Math.round(cycleMs - 5500));
  const returningParks = grid.locator(".guide-repeat .guide-row").first();
  await expect(returningParks).toBeInViewport({ratio: 0.5});
  const parksTitle = await returningParks.locator(".guide-current strong").innerText();
  await returningParks.click();
  await expect(page.locator(".channel-window")).toHaveText("02");
  await expect(page.locator("video")).toHaveAttribute("aria-label", parksTitle);
});
