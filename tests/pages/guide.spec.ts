import {expect, test} from "@playwright/test";

test("channel 01 follows the live schedule and tunes a listing at its actual broadcast position", async ({page}) => {
  await page.emulateMedia({reducedMotion: "reduce"});
  await page.clock.install({time: new Date("2025-06-01T20:00:00Z")});
  await page.goto("./");
  const guide = page.getByRole("region", {name: "TV Guide"});
  const previous = page.getByRole("button", {name: "Previous channel", exact: true});
  const next = page.getByRole("button", {name: "Next channel", exact: true});
  await previous.click();
  await expect(page.locator(".channel-window")).toHaveText("01");
  const parks = guide.getByRole("button", {name: /^Tune to channel 02, National Parks\./});
  await expect(parks.locator(".guide-slot").first()).toHaveText("Above the Grand Canyon");
  await expect(parks.locator(".guide-next")).toContainText("Above the Grand Canyon");
  await expect(guide.locator("video")).toBeVisible();

  await page.clock.fastForward(90_000);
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
  await previous.click();
  await expect(page.locator(".channel-window")).toHaveText("04");
  await next.click();
  await expect(guide).toBeVisible();
  await page.getByRole("button", {name: "POWER", exact: true}).click();
  await expect(guide).toHaveCount(0);
  await expect(video).toHaveCount(0);
});

test("the cable listings roll on a small screen and hold still for a keyboard selection", async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.clock.install({time: new Date("2025-06-01T20:00:00Z")});
  await page.goto("./");
  await page.getByRole("button", {name: "Previous channel", exact: true}).click();
  const guide = page.getByRole("region", {name: "TV Guide"});
  await expect(guide.locator(".guide-network")).toHaveText("National Parks");
  await page.mouse.move(0, 0);
  await page.clock.fastForward(9000);
  await expect(guide.locator(".guide-network")).toHaveText("Space Archive");
  await expect.poll(() => guide.locator(".guide-listings").evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  const space = guide.getByRole("button", {name: /^Tune to channel 03,/});
  await space.focus();
  await page.clock.fastForward(9000);
  await expect(guide.locator(".guide-network")).toHaveText("Space Archive");
  await page.keyboard.press("ArrowDown");
  await expect(guide.getByRole("button", {name: /^Tune to channel 04,/})).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(guide).toHaveCount(0);
  await expect(page.locator(".channel-window")).toHaveText("04");
  await expect(page.locator("video")).toHaveAttribute("aria-label", "Big Buck Bunny");
});
