import {expect, test} from "@playwright/test";

const forecastURL = "https://api.open-meteo.com/v1/forecast?**";
const cityURL = "https://photon.komoot.io/reverse?**";
test.use({permissions: ["geolocation"], geolocation: {latitude: 44.97781, longitude: -93.26501}});
test.beforeEach(async ({page}) => {
  await page.route(cityURL, route => {
    const coords = new URL(route.request().url()).searchParams;
    const cities: Record<string, object> = {
      "44.98,-93.27": {type: "street", name: "Nicollet Mall", city: "Minneapolis", state: "Minnesota"},
      "39.74,-104.99": {type: "street", city: "Denver", state: "Colorado"},
      "35.23,-80.84": {type: "city", name: "Charlotte", state: "North Carolina"}
    };
    const properties = cities[coords.get("lat") + "," + coords.get("lon")];
    return route.fulfill({json: {features: properties ? [{properties}] : []}});
  });
});
const report = {
  timezone: "America/New_York",
  current: {time: "2025-06-01T16:00", temperature_2m: 78, apparent_temperature: 80, relative_humidity_2m: 64,
    pressure_msl: 1014, wind_speed_10m: 8, wind_direction_10m: 225, weather_code: 2, is_day: 1},
  hourly: {time: ["16:00", "17:00", "18:00", "19:00", "20:00"].map(hour => "2025-06-01T" + hour),
    temperature_2m: [78, 77, 76, 75, 74], weather_code: [2, 2, 3, 61, 3], is_day: [1, 1, 1, 1, 0],
    precipitation_probability: [0, 10, 10, 60, 30]},
  daily: {time: ["2025-06-01", "2025-06-02", "2025-06-03", "2025-06-04"],
    temperature_2m_max: [80, 83, 84, 79], temperature_2m_min: [65, 63, 67, 68], weather_code: [2, 0, 2, 95]}
};

for (const width of [1280, 390]) {
  test(`TV Guide and Retro Weather match the video channel info overlay at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 800});
    await page.route(forecastURL, route => route.fulfill({json: report}));
    await page.clock.install({time: new Date("2025-06-01T20:00:00Z")});
    await page.clock.pauseAt(new Date("2025-06-01T20:00:01Z"));
    await page.goto("./");
    const info = page.locator(".station-id");
    const number = info.locator("strong");
    await expect(number).toHaveText("CH 02");
    const {x, y} = (await number.boundingBox())!;
    const backgrounds = () => info.evaluate(el => [null, "::before", "::after"].map(layer => getComputedStyle(el, layer).background));
    const videoBackgrounds = await backgrounds();
    const previous = page.getByRole("button", {name: "Previous channel", exact: true});
    for (const lines of [["CH 01", "TV Guide"], ["CH 00", "Retro Weather", "Current Conditions"]]) {
      await previous.click();
      await expect(info.locator("strong, span, small")).toHaveText(lines);
      expect(await number.boundingBox()).toMatchObject({x, y});
      expect(await backgrounds()).toEqual(videoBackgrounds);
      await page.clock.fastForward(2300);
      await expect(info).toHaveCount(0);
      await page.keyboard.press("i");
      await expect(info.locator("strong, span, small")).toHaveText(lines);
    }
  });
}

test("the guide tunes the live forecast and cabinet audio follows the weather station", async ({page, baseURL}) => {
  let requests = 0;
  let cityRequests = 0;
  page.on("request", req => { if (req.url().startsWith("https://photon.komoot.io/")) cityRequests++; });
  await page.route(forecastURL, route => { requests++; return route.fulfill({json: report}); });
  await page.emulateMedia({reducedMotion: "reduce"});
  await page.clock.install({time: new Date("2025-06-01T20:00:00Z")});
  await page.goto("./");
  await page.getByRole("button", {name: "Previous channel", exact: true}).click();
  const listing = page.getByRole("button", {name: /^Tune to channel 00, Retro Weather/});
  await listing.focus();
  await expect(page.getByRole("button", {name: "Watch Retro Weather"})).toBeVisible();
  expect(requests).toBe(0);
  expect(cityRequests).toBe(0);
  await listing.press("Enter");
  const weather = page.getByRole("region", {name: "Retro Weather"});
  await expect(weather.getByRole("heading", {name: "Current Conditions"})).toBeVisible();
  await expect(weather).toContainText("SW 8 mph");
  const cityHeading = weather.getByRole("heading", {name: "Minneapolis, Minnesota"});
  await expect(cityHeading).toBeVisible();
  await expect(weather).toContainText("44.98°N · 93.27°W");
  await expect(page.locator("audio, video")).toHaveCount(0);

  await page.getByRole("button", {name: "Unmute", exact: true}).click();
  const audio = page.locator("audio");
  const playing = () => audio.evaluate((el: HTMLAudioElement) => !el.paused && el.readyState >= el.HAVE_CURRENT_DATA && el.currentTime > 0);
  await expect.poll(playing).toBe(true);
  await expect(audio).toHaveJSProperty("currentSrc", new URL("weather/forecast-jazz.mp3", baseURL).href);
  await expect(audio).toHaveJSProperty("volume", 0.65);
  const original = await page.evaluateHandle(() => document.querySelector("audio")!);
  await page.getByRole("slider", {name: "Volume"}).press("End");
  await expect(audio).toHaveJSProperty("volume", 1);
  await page.setViewportSize({width: 280, height: 600});
  await page.clock.fastForward(21_000);
  await expect(weather.getByRole("heading", {name: "Hourly Forecast"})).toBeVisible();
  await expect(cityHeading).toBeVisible();
  await expect(weather.getByRole("rowheader")).toHaveText(["5 PM", "6 PM", "7 PM", "8 PM"]);
  const lastHour = (await weather.getByRole("row").last().boundingBox())!;
  const footer = (await weather.locator("footer").boundingBox())!;
  expect(lastHour.y + lastHour.height).toBeLessThanOrEqual(footer.y);
  await page.clock.fastForward(16_000);
  await expect(weather.getByRole("heading", {name: "Extended Outlook"})).toBeVisible();
  await expect(cityHeading).toBeVisible();
  await expect(weather).toContainText("Thunderstorms");
  expect(await original.evaluate(el => el.isConnected && !el.paused)).toBe(true);
  expect(requests).toBe(1);

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {configurable: true, value: true});
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(audio).toHaveJSProperty("paused", true);
  await page.evaluate(() => { Reflect.deleteProperty(document, "hidden"); document.dispatchEvent(new Event("visibilitychange")); });
  await expect.poll(playing).toBe(true);
  await page.getByRole("button", {name: "Mute", exact: true}).click();
  expect(await original.evaluate(el => el.paused)).toBe(true);
  await page.getByRole("button", {name: "Unmute", exact: true}).click();
  await expect.poll(playing).toBe(true);
  const beforePower = await page.evaluateHandle(() => document.querySelector("audio")!);
  const power = page.getByRole("button", {name: "POWER", exact: true});
  await power.click();
  await expect(weather).toHaveCount(0);
  expect(await beforePower.evaluate(el => el.paused)).toBe(true);
  await power.click();
  await expect.poll(playing).toBe(true);
  await expect(cityHeading).toBeVisible();
  expect(cityRequests).toBe(1);
  const beforeTune = await page.evaluateHandle(() => document.querySelector("audio")!);
  await page.getByRole("button", {name: "Next channel", exact: true}).click();
  await expect(page.getByRole("region", {name: "TV Guide"})).toBeVisible();
  expect(await beforeTune.evaluate(el => el.paused)).toBe(true);
});

test("a failed forecast can retry and a selected city survives reload", async ({page}) => {
  let online = false;
  const coordinates: string[] = [];
  await page.route(forecastURL, route => {
    const params = new URL(route.request().url()).searchParams;
    coordinates.push(params.get("latitude") + "," + params.get("longitude"));
    return route.fulfill(online ? {json: report} : {status: 503, body: ""});
  });
  await page.route("https://geocoding-api.open-meteo.com/v1/search?**", route => route.fulfill({
    json: {results: [{name: "Des Moines", admin1: "Iowa", country_code: "US", latitude: 41.6, longitude: -93.61}]}
  }));
  await page.goto("./");
  await expect(page.locator("video")).toBeVisible();
  await page.keyboard.type("00");
  const weather = page.getByRole("region", {name: "Retro Weather"});
  await expect(weather.getByText("Forecast unavailable")).toBeVisible();
  online = true;
  await weather.getByRole("button", {name: "Retry forecast"}).click();
  await expect(weather.locator("footer")).toContainText("78°F");
  await page.getByRole("button", {name: "Television menu", exact: true}).click();
  const menu = page.getByRole("dialog");
  await expect(menu.getByRole("combobox", {name: "Channel", exact: true})).toHaveValue("weather");
  await expect(menu.getByLabel("Break interval")).toHaveCount(0);
  await menu.getByRole("textbox", {name: "City or ZIP code"}).fill("50309");
  await menu.getByRole("button", {name: "Search", exact: true}).click();
  await menu.getByRole("button", {name: "Des Moines, Iowa, US"}).click();
  await expect(weather.getByRole("heading", {name: "Des Moines, Iowa, US"})).toBeVisible();
  await expect(weather.locator("footer")).toContainText("78°F");
  await page.reload();
  await expect(weather.getByRole("heading", {name: "Des Moines, Iowa, US"})).toBeVisible();
  await expect(weather.locator("footer")).toContainText("78°F");
  await page.getByRole("button", {name: "Television menu", exact: true}).click();
  await menu.getByRole("button", {name: "Use my location"}).click();
  await expect(weather.getByRole("heading", {name: "Minneapolis, Minnesota"})).toBeVisible();
  await expect(weather.locator("footer")).toContainText("78°F");
  await page.context().setGeolocation({latitude: 39.7392, longitude: -104.9903});
  await expect(weather.getByRole("heading", {name: "Denver, Colorado"})).toBeVisible();
  await expect(weather).toContainText("39.74°N · 104.99°W");
  await expect(weather.locator("footer")).toContainText("78°F");
  expect(coordinates).toEqual(["44.98,-93.27", "44.98,-93.27", "41.6,-93.61", "41.6,-93.61", "44.98,-93.27", "39.74,-104.99"]);
});

test("location denial tunes the Atlanta forecast", async ({page}) => {
  const lookups: string[] = [];
  page.on("request", req => { if (req.url().startsWith("https://photon.komoot.io/")) lookups.push(req.url()); });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {value: {
      watchPosition(_: PositionCallback, fail: PositionErrorCallback) {
        queueMicrotask(() => fail({code: 1, message: "Permission denied"} as GeolocationPositionError));
        return 1;
      },
      clearWatch() {}
    }});
  });
  const coordinates: string[] = [];
  await page.route(forecastURL, route => {
    const params = new URL(route.request().url()).searchParams;
    coordinates.push(params.get("latitude") + "," + params.get("longitude"));
    return route.fulfill({json: report});
  });
  await page.goto("./");
  await expect(page.locator("video")).toBeVisible();
  await page.keyboard.type("00");
  const weather = page.getByRole("region", {name: "Retro Weather"});
  await expect(weather.getByRole("heading", {name: "Atlanta, GA"})).toBeVisible();
  await expect(weather.getByText("Default location")).toBeVisible();
  await expect(weather.locator("footer")).toContainText("78°F");
  expect(coordinates).toEqual(["33.749,-84.388"]);
  expect(lookups).toEqual([]);
});

test("an unanswered location prompt airs Atlanta until the device supplies a position", async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {value: {
      watchPosition(success: PositionCallback) {
        window.addEventListener("position-fix", () => success({coords: {latitude: 35.23, longitude: -80.84}} as GeolocationPosition), {once: true});
        return 1;
      },
      clearWatch() {}
    }});
  });
  await page.route(forecastURL, route => route.fulfill({json: report}));
  await page.clock.install();
  await page.goto("./");
  await page.getByRole("button", {name: "Television menu", exact: true}).click();
  await page.getByRole("combobox", {name: "Channel", exact: true}).selectOption("weather");
  await page.getByRole("button", {name: "Watch channel 00"}).click();
  const weather = page.getByRole("region", {name: "Retro Weather"});
  await expect(weather.getByText("Finding your location…")).toBeVisible();
  await page.clock.fastForward(10_100);
  await expect(weather.getByRole("heading", {name: "Atlanta, GA"})).toBeVisible();
  await expect(weather.locator("footer")).toContainText("78°F");
  const request = page.waitForRequest(req => new URL(req.url()).searchParams.get("latitude") === "35.23");
  await page.evaluate(() => window.dispatchEvent(new Event("position-fix")));
  await request;
  await expect(weather.getByRole("heading", {name: "Charlotte, North Carolina"})).toBeVisible();
  await expect(weather).toContainText("35.23°N · 80.84°W");
  await expect(weather.getByText("Default location")).toHaveCount(0);
  await expect(weather.locator("footer")).toContainText("78°F");
});

test("a failed city lookup leaves the local forecast on air and can recover independently", async ({page}) => {
  let requests = 0;
  await page.route(forecastURL, route => { requests++; return route.fulfill({json: report}); });
  // This intercept takes precedence over the regular city response for the first lookup.
  await page.route(cityURL, route => route.fulfill({status: 503, body: ""}), {times: 1});
  await page.goto("./");
  await page.getByRole("button", {name: "Television menu", exact: true}).click();
  const failed = page.waitForResponse(response => response.url().startsWith("https://photon.komoot.io/") && response.status() === 503);
  await page.getByRole("combobox", {name: "Channel", exact: true}).selectOption("weather");
  await page.getByRole("button", {name: "Watch channel 00"}).click();
  await failed;
  const weather = page.getByRole("region", {name: "Retro Weather"});
  await expect(weather.getByRole("heading", {name: "44.98°N · 93.27°W"})).toBeVisible();
  await expect(weather.locator("footer")).toContainText("78°F");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(weather.getByRole("heading", {name: "Minneapolis, Minnesota"})).toBeVisible();
  expect(requests).toBe(1);
});
