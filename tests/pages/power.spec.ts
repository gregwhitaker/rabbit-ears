import {expect, test, type Page} from "@playwright/test";

async function powerFrame(page: Page, milliseconds: number) {
  return page.locator(".screen-wrap").evaluate((glass, time) => {
    for (const animation of glass.getAnimations({subtree: true})) {
      if (animation instanceof CSSAnimation && animation.animationName.startsWith("crt-")) {
        animation.pause();
        animation.currentTime = time;
      }
    }
    const beam = getComputedStyle(glass, "::after");
    const face = glass.getBoundingClientRect();
    const picture = glass.querySelector(".crt-picture")?.getBoundingClientRect();
    return {beamWidth: parseFloat(beam.width) / face.width, glow: Number(beam.opacity),
      pictureHeight: (picture?.height ?? 0) / face.height};
  }, milliseconds);
}

test("the CRT collapses the playing picture to a line and dot and opens it again", async ({page}) => {
  await page.clock.install({time: new Date("2025-06-01T20:00:00Z")});
  await page.clock.pauseAt(new Date("2025-06-01T20:00:01Z"));
  await page.goto("./");
  await page.addStyleTag({content: ".screen-wrap::after, .crt-picture { animation-play-state: paused !important; }"});
  const power = page.getByRole("button", {name: "POWER", exact: true});
  const video = page.locator("video");
  await expect(video).toBeVisible();
  await page.getByRole("button", {name: "Unmute", exact: true}).click();
  await power.click();
  await expect(video).toHaveJSProperty("muted", true);
  const collapse = await powerFrame(page, 135);
  expect(collapse.pictureHeight).toBeGreaterThan(0);
  expect(collapse.pictureHeight).toBeLessThan(.15);
  expect(collapse.beamWidth).toBeGreaterThan(.8);
  expect(collapse.glow).toBeGreaterThan(.5);
  await page.clock.runFor(350);
  await expect(video).toHaveCount(0);
  const dot = await powerFrame(page, 350);
  expect(dot.beamWidth).toBeLessThan(.03);
  expect(dot.glow).toBeGreaterThan(.6);
  await page.clock.runFor(250);

  await power.click();
  const spark = await powerFrame(page, 65);
  expect(spark.beamWidth).toBeLessThan(.03);
  expect(spark.glow).toBeGreaterThan(.6);
  const line = await powerFrame(page, 170);
  expect(line.beamWidth).toBeGreaterThan(.8);
  expect(line.pictureHeight).toBeLessThan(.04);
  const opening = await powerFrame(page, 250);
  expect(opening.pictureHeight).toBeGreaterThan(.2);
  expect(opening.pictureHeight).toBeLessThan(.8);
  await page.clock.runFor(600);
  expect((await powerFrame(page, 600)).pictureHeight).toBeCloseTo(1);
  await expect(video).toBeVisible();
  await expect(video).toHaveJSProperty("muted", false);
});

test("waking during shutdown keeps the new picture and reduced motion switches immediately", async ({page}) => {
  await page.clock.install({time: new Date("2025-06-01T20:00:00Z")});
  await page.clock.pauseAt(new Date("2025-06-01T20:00:01Z"));
  await page.goto("./");
  const power = page.getByRole("button", {name: "POWER", exact: true});
  const screen = page.locator(".screen-wrap");
  await power.click();
  await page.getByRole("button", {name: "Television menu", exact: true}).click();
  await page.clock.runFor(600);
  await expect(power).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("dialog", {name: "Television menu"})).toBeVisible();

  await page.emulateMedia({reducedMotion: "reduce"});
  await power.click();
  await expect(page.locator("video")).toHaveCount(0);
  await expect(screen).not.toHaveAttribute("data-power", /.+/);
  await page.reload();
  await expect(power).toHaveAttribute("aria-pressed", "false");
  await power.click();
  await expect(page.locator("video")).toBeVisible();
  await expect(screen).not.toHaveAttribute("data-power", /.+/);
  await expect(page.locator(".crt-picture")).toHaveCSS("transform", "none");
});
