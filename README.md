# Rabbit Ears

A browser television for videos on your computer. Each channel follows a wall-clock schedule, including its commercial breaks. Tuning back, reloading, or switching the set off and on takes you to the current broadcast.

![Rabbit Ears’ woodgrain television tuned to channel 02, National Parks, showing the Grand Canyon.](docs/rabbit-ears-tv.jpg)

## Deploy to GitHub Pages

On a first visit, the hosted TV tunes to **02 National Parks**. Tune up to **03 Space Archive** or **04 Cartoon Club**. Their videos, posters, and all 15 archival commercials ship with the site. [Watch the example channels](https://gregwhitaker.github.io/rabbit-ears/).

1. In the repository’s **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source.
2. Push to `main`, or run **Deploy to GitHub Pages** from the **Actions** tab. The workflow tests playback, publishes `apps/web/dist/`, and shows the site URL in the deployment summary.

To preview the same build locally, run these commands from the repository root and open the printed URL.

```sh
npm ci
npm run build:pages
npm run preview -- --mode pages --base /rabbit-ears/
```

## Run locally

```sh
npm install
npm run dev
```

Open the local address printed by Vite. Drop videos into the project’s `videos/` folder while the TV is running. To watch another folder, press **FOLDER** on the cabinet, browse to it, and select **Use this folder**. The TV remembers your choice and watches its subfolders too. Sample channels play while the folder is empty.

The local server also accepts a startup folder through `RABBIT_EARS_FOLDER`.

```sh
RABBIT_EARS_FOLDER="/path/to/videos" npm run dev
```

A folder selected on the cabinet takes precedence over the startup folder. New channels appear automatically after files finish copying. Changes to an existing channel’s playlist take effect at its next program boundary, after any scheduled break.

## Organize channels and breaks

- Each video at the top level becomes a channel. Each subfolder becomes one channel, playing its videos and nested videos in natural filename order.
- The built-in rotation has 15 archival commercials, with four from the 1970s, four from the 1980s, and seven from the 1990s. Choose a decade or turn breaks off for the current channel in **MENU**. Credits are under **Media credits**.
- To include your own spots, put them under `Commercials/1970s/`, `Commercials/1980s/`, or `Commercials/1990s/` in your video folder.
- In **MENU → Break interval**, choose how often commercials interrupt the current channel. Try **Every 5 seconds** on a short video, or pick a longer interval up to 30 minutes. The interval counts only time in the video. Changing it keeps your place, and any commercial break already playing finishes. The TV remembers the setting for each channel.
- Choose **Apply to all channels** beneath the interval to use it across the TV. New channels you add inherit it too. Each channel keeps its commercial decade or **Off** setting, and you can still adjust one channel afterward.
- **Automatic (20 min+)** is the default. Videos at least 20 minutes long get evenly spaced breaks in blocks of roughly 15 minutes. A 22-minute episode breaks at minute 11, and a 45-minute show breaks at minutes 15 and 30.
- A cue file takes precedence over the channel’s interval for that video. To choose exact times, place `Feature.breaks.json` beside `Feature.mp4`. For example, `{"cuePointsMs":[720000]}` sets a single break at minute 12. An empty list (`{"cuePointsMs":[]}`) keeps that program’s commercials between airings.

Turn the dial or use the arrow keys to tune. Type a channel number for direct tuning. Choose **MENU → Sample channels** to watch the examples and **MENU → My video channels** to return to your folder’s last channel. **M** mutes, **I** shows the current program, and **F** toggles full screen.

Hiding or closing the TV stops playback. Returning to it tunes back to the current point in the broadcast.

## Check the project

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Use `npm run preview` to run the production build with the same local folder reader.

## License

Rabbit Ears source code is licensed under the [Apache License 2.0](LICENSE). For the sources and reuse terms of the bundled demo videos and commercials, see **Media credits** in the TV menu.
