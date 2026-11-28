import {expect, test} from "@playwright/test";
import {isDefaultUploadsLookup} from "./defaultUploads";

test("reversing the channel knob changes its visible direction on the next frame", async ({page}) => {
  const start = Date.UTC(2025, 5, 1, 20);
  await page.clock.install({time: start});
  await page.clock.pauseAt(start + 1000);
  await page.emulateMedia({reducedMotion: "no-preference"});
  await page.route(isDefaultUploadsLookup, route => route.abort());
  await page.goto("./");
  const knob = page.getByRole("button", {name: "Turn channel dial"});
  const channel = page.locator(".channel-window");
  await expect(channel).toHaveText("02");
  const {width, height} = (await knob.boundingBox())!;
  const click = (direction: number) => knob.click({position: {x: width * (direction < 0 ? .05 : .95), y: height / 2}});
  const angle = () => knob.locator(".dial-grip").evaluate(grip => parseFloat(getComputedStyle(grip).rotate));
  async function checkFrames(direction: number, count: number) {
    let before = await angle();
    for (let i = 0; i < count; i++) {
      await page.clock.runFor(16);
      const after = await angle();
      expect((after - before) * direction).toBeGreaterThan(0);
      before = after;
    }
  }

  await click(1);
  await click(1);
  await expect(channel).toHaveText("04");
  await checkFrames(1, 1);
  await click(-1);
  await expect(channel).toHaveText("03");
  await checkFrames(-1, 2);
  await click(1);
  await expect(channel).toHaveText("04");
  await checkFrames(1, 2);
});

test("a channel with a delayed video response opens on its live frame", async ({page}) => {
  const start = Date.UTC(2025, 5, 1, 20);
  await page.clock.setFixedTime(start);
  await page.goto("./");
  const video = page.locator("video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);

  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/demo/apollo-11.mp4", async route => {
    await waiting;
    await route.continue();
  });

  try {
    const request = page.waitForRequest("**/demo/apollo-11.mp4");
    await page.getByRole("button", {name: "Next channel", exact: true}).click();
    await request;
    await expect(page.getByText("CH 03", {exact: true})).toBeVisible();
    await expect(video).toBeHidden();
    await page.clock.setFixedTime(start + 6000);
    await video.evaluate((v: HTMLVideoElement) => {
      const frame: VideoFrameRequestCallback = (_, {mediaTime}) => {
        if (v.checkVisibility({visibilityProperty: true})) v.dataset.firstPicture = String(mediaTime);
        else v.requestVideoFrameCallback(frame);
      };
      v.requestVideoFrameCallback(frame);
    });
  } finally {
    release();
  }

  await expect(video).toHaveAttribute("data-first-picture", /.+/);
  // Space Archive was 23.1 seconds into the film at tune-in.
  expect(Number(await video.getAttribute("data-first-picture"))).toBeCloseTo(29.1, 0);
});
