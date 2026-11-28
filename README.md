# Rabbit Ears

A browser television for videos on your computer, YouTube channels, and playlists. Each station follows a wall-clock schedule. Tuning back, reloading, or switching the set off and on takes you to the current broadcast.

![Rabbit Ears’ woodgrain television tuned to channel 02, National Parks, showing the Grand Canyon.](docs/rabbit-ears-tv.jpg)

## Deploy to GitHub Pages

On a first visit, the hosted TV tunes to **02 National Parks**. Tune up to **03 Space Archive** or **04 Cartoon Club**. Their videos, posters, and all 19 archival spots ship with the site. [Watch the example channels](https://gregwhitaker.github.io/rabbit-ears/).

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

## Add a YouTube station

Open **MENU → Add YouTube channel**, paste a channel link, an `@handle`, or a playlist link, and choose **Add to dial**. Rabbit Ears tunes to the new station and saves its number in this browser. You can reach it from both the sample and folder lineups. Pasting the same source again refreshes its station. To remove it, tune to it and choose **MENU → Remove from dial**.

The station plays recorded videos in playlist order through YouTube’s embedded player. It skips private, age-restricted, and non-embeddable videos, along with active and upcoming streams. Rabbit Ears checks for lineup changes daily while open and applies them at a program boundary. The player handles YouTube ads, and the cabinet’s volume and mute controls work on these stations.

Enable **YouTube Data API v3** for your Google Cloud project and create a browser API key. Restrict it to that API and the website origins serving your TV. A browser key is visible to visitors. [Google’s setup guide](https://developers.google.com/youtube/data/getting-started)

- **Local TV** — Enter the key in the import form the first time. It is saved in this browser on localhost. You can also set `VITE_YOUTUBE_API_KEY` in `apps/web/.env.local` and restart Vite.
- **GitHub Pages** — Set the repository Actions **variable** `VITE_YOUTUBE_API_KEY` and rerun the Pages workflow. This configures imports for everyone visiting the site.

## Organize channels and breaks

- Each video at the top level becomes a channel. Each subfolder becomes one channel, playing its videos and nested videos in natural filename order.
- The built-in rotation has 19 archival commercials and PSAs, with six from the 1970s, five from the 1980s, and eight from the 1990s. Choose a decade or turn breaks off for the current channel in **MENU**. Credits are under **Media credits**.
- To include your own spots, put them under `Commercials/1970s/`, `Commercials/1980s/`, or `Commercials/1990s/` in your video folder.
- In **MENU → Break interval**, choose how often commercials interrupt the current channel. Try **Every 30 seconds** on a short video, or choose **5, 15, or 30 minutes** for longer programs. The interval counts only time in the video. Changing it keeps your place, and any commercial break already playing finishes. The TV remembers the setting for each channel.
- Choose **Apply to all channels** beneath the interval to use it across the TV. New channels you add inherit it too. Each channel keeps its commercial decade or **Off** setting, and you can still adjust one channel afterward.
- **Automatic (20 min+)** is the default. Videos at least 20 minutes long get evenly spaced breaks in blocks of roughly 15 minutes. A 22-minute episode breaks at minute 11, and a 45-minute show breaks at minutes 15 and 30.
- A cue file takes precedence over the channel’s interval for that video. To choose exact times, place `Feature.breaks.json` beside `Feature.mp4`. For example, `{"cuePointsMs":[720000]}` sets a single break at minute 12. An empty list (`{"cuePointsMs":[]}`) keeps that program’s commercials between airings.

Turn the dial or use the arrow keys to tune. Type a channel number for direct tuning. Choose **MENU → Sample channels** to watch the examples and **MENU → My video channels** to return to your folder’s last channel. **M** mutes, **I** shows the current program, and **F** toggles full screen.

Tune to **01 · TV Guide** for live listings. The split screen previews a station above the **Now Showing** and **Up Next** grid. During commercials, the listing shows when the program starts or resumes. Click or tap a row to tune in, or use **↑ / ↓** to choose a station and **Enter** to watch.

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
