# Rabbit Ears

Rabbit Ears is a retro TV in your browser. Watch the built-in stations or make your own from video folders, YouTube channels, and playlists. Each station keeps its own schedule. When you tune back in, you join the broadcast in progress.

**[Watch the live demo](https://gregwhitaker.github.io/rabbit-ears/)**

[![Rabbit Ears’ woodgrain television tuned to channel 02, National Parks, showing the Grand Canyon.](docs/rabbit-ears-tv.jpg)](https://gregwhitaker.github.io/rabbit-ears/)

## Tune in

Click or scroll the dial, use the arrow keys, or type a channel number. The TV starts muted. Press **M** for sound, **I** to see what’s playing, or **F** for full screen.

Open **MENU** and pick a channel from the dropdown to edit its settings. Close the menu to return to your broadcast, or choose **Watch channel** to tune to the channel you picked.

| Starting demo lineup | What’s on |
| --- | --- |
| **00 · Retro Weather** | Current conditions and forecasts set to jazz. Allow location or search for a city or ZIP code in **MENU**. If your location is unavailable, you’ll see Atlanta, Georgia. |
| **01 · TV Guide** | See what’s on now and next. Click a listing to watch, or use **↑ / ↓** to select one and **Enter** to tune in. |
| **02–04** | National Parks, Space Archive, and Cartoon Club. Each station alternates between two shows. |

## Add a YouTube station

1. Open **MENU → Add YouTube channel**.
2. Paste a channel link, an `@handle`, or a playlist link.
3. Choose **Add to dial**. The TV tunes to your station and remembers it in this browser, whether you’re watching sample channels or your own.

Stations play recorded videos in playlist order using YouTube’s embedded player. For large channels, the player may show only part of the archive. The TV checks your added stations for updates daily while open. Add the same link again to refresh sooner, or choose **MENU → Remove from dial** while watching a station to remove it.

Click or tap the picture for YouTube’s player controls. If the edges of a video are cropped, choose **MENU → Picture size → Fit entire video**.

## Turn a video folder into channels

Press **FOLDER** on the TV and choose a folder of videos your browser can play. The live demo reads them directly from your device. Browsers that can remember a folder watch it for changes. Browsers that grant access only to the selected files ask you to choose the folder again after a reload or when you want to rescan it.

```text
videos/
├── Road Trip.mp4
└── Cartoons/
    ├── Episode 2.mp4
    └── Episode 10.mp4
```

Each top-level video becomes its own channel, so **Road Trip** plays on repeat. A folder like **Cartoons** becomes one channel that plays all its videos, including those in subfolders, in filename order.

When the TV watches a folder, new channels appear after files finish copying. Playlist changes take effect with the next program. The TV lists unreadable videos under **MENU → Files needing attention**. Choose **MENU → Sample channels** to revisit the built-in stations and **MENU → My video channels** to reopen your folder.

## Customize commercial breaks

Sample and folder channels air vintage commercials and PSAs between shows. Open **MENU → Commercials** on one of those channels to pick a decade, mix decades, or turn breaks **Off**. YouTube handles its own ads.

**Break interval** sets when a show pauses. With **Automatic (20 min+)**, short videos play through and a 22-minute episode breaks at minute 11. You can also choose 30 seconds or 5, 15, or 30 minutes. **Apply to all channels** uses the interval for existing and new channels.

<details>
<summary>Add your own commercials or set exact break times</summary>

Put your spots in `Commercials/1970s/`, `Commercials/1980s/`, or `Commercials/1990s/` inside your video folder.

To set a break at minute 12 of `Feature.mp4`, save `{"cuePointsMs":[720000]}` in `Feature.breaks.json` beside the video. Cue times are in milliseconds and override the channel interval for that video. An empty list (`{"cuePointsMs":[]}`) keeps breaks between airings.

</details>

## Run locally

With Git, Node.js 24, and npm installed, run these commands in a terminal.

```sh
git clone https://github.com/gregwhitaker/rabbit-ears.git
cd rabbit-ears
npm ci
npm run dev
```

Open the local address printed in the terminal. Put videos in the project’s `videos/` folder, or press **FOLDER**, browse to another folder, and choose **Use this folder**. The sample channels play while your folder is empty.

<details>
<summary>Startup folder, builds, and tests</summary>

To set a startup folder on macOS or Linux, run `RABBIT_EARS_FOLDER="/path/to/videos" npm run dev`. A folder selected on the TV takes precedence.

- Build with `npm run build` and serve the production build locally with `npm run preview`.
- Run unit tests with `npm test`. For browser tests, run `npx playwright install chromium` once, then `npm run test:browser` for the local TV or `npm run test:pages` for the demo build.
- YouTube imports use the embedded player and look up public channel handles through rss2json. To load larger catalogs through the YouTube Data API, set `VITE_YOUTUBE_API_KEY` when building. [YouTube player reference](https://developers.google.com/youtube/iframe_api_reference) · [rss2json](https://rss2json.com/docs)

</details>

## Credits and license

Open **MENU → Media credits** for the sources and reuse terms of the bundled videos and commercials. Retro Weather uses approximate coordinates to get forecasts from Open-Meteo and city names from Photon. [Weather data](https://open-meteo.com/) · [City names](https://photon.komoot.io/) · [RetroCast inspiration](https://weather.com/retro/)

The weather soundtrack combines two recordings by Kevin MacLeod under CC BY 4.0. [Local Forecast - Slower](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1300011) · [Airport Lounge](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100806) · [Music license](https://creativecommons.org/licenses/by/4.0/)

Rabbit Ears source code is licensed under the [Apache License 2.0](LICENSE).
