# Rabbit Ears

A browser television for videos on your computer, YouTube channels, and playlists. Each station follows a wall-clock schedule. Tuning back, reloading, or switching the set off and on takes you to the current broadcast.

[Watch the live demo](https://gregwhitaker.github.io/rabbit-ears/)

A fresh GitHub Pages dial includes **05 · Cleetus McFarland** and **06 · SmarterEveryDay**. Each starts with three episodes and checks its YouTube channel for new uploads daily. If you already have YouTube stations saved, they keep their numbers.

[![Rabbit Ears’ woodgrain television tuned to channel 02, National Parks, showing the Grand Canyon.](docs/rabbit-ears-tv.jpg)](https://gregwhitaker.github.io/rabbit-ears/)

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

## Tune to Retro Weather

Channel **00 · Retro Weather** is on every dial. Type **00**, turn down one channel from TV Guide, or select its listing. Allow location when you tune in to see current conditions, the next four hours, and a three-day outlook for your area. If location access is off or a position takes longer than ten seconds, the station airs Atlanta, Georgia. A later location fix switches the forecast to your area automatically. The station uses approximate coordinates to look up your city and state with Photon and fetch your forecast from Open-Meteo. The forecast refreshes every 15 minutes while watching. To follow a particular city, search for a city or ZIP code in **MENU**. Choose **Use my location** there to return to the device forecast. [Weather data](https://open-meteo.com/) · [City names](https://photon.komoot.io/) · [RetroCast inspiration](https://weather.com/retro/)

Unmute the cabinet to hear Kevin MacLeod’s “Local Forecast - Slower” and “Airport Lounge” over the forecast. The electric piano, bass, and vibraphone play continuously across forecast screens. Both recordings are bundled with the station under CC BY 4.0. [Local Forecast - Slower](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1300011) · [Airport Lounge](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100806) · [Music license](https://creativecommons.org/licenses/by/4.0/)

## Add a YouTube station

Open **MENU → Add YouTube channel**, paste a channel link, an `@handle`, or a playlist link, and choose **Add to dial**. Rabbit Ears tunes to the new station and saves its number in this browser. You can reach it from both the sample and folder lineups. Pasting the same source again refreshes its station. To remove it, tune to it and choose **MENU → Remove from dial**.

The station plays recorded videos in playlist order through YouTube’s embedded player. It skips private, age-restricted, and non-embeddable videos, along with active and upcoming streams. Rabbit Ears checks for lineup changes daily while open and applies them at a program boundary. The player handles YouTube ads, and the cabinet’s volume and mute controls work on these stations.

YouTube stations open in **Fill screen**, which centers the picture and crops its edges to fill the glass. Under **MENU → Picture size**, **Fit entire video** shows the full frame. **Extra zoom** crops further for videos with black borders in the recording. The TV remembers this choice across YouTube stations.

The YouTube stations one step up and down the dial start playing their current programs silently behind the selected channel. Turning to a warmed-up station brings that same player forward and restores the cabinet volume. While a station is still tuning, blue interference rolls across the glass and bends the picture horizontally. It clears about five seconds after playback starts, including time spent playing in the background. With reduced motion enabled, the interference stays still as the picture fades in.

Click or tap the glass to clear the interference immediately and use YouTube’s controls in the full player. Move the mouse off the glass or choose **Hide YouTube controls** to return to the broadcast view.

Link-only imports work locally and on GitHub Pages. For handles and older channel names, Rabbit Ears sends the public channel path to rss2json to discover its channel ID. Playlist links and `/channel/UC…` links go directly to YouTube. The TV reads titles and runtimes by cuing the entries YouTube exposes in its embedded playlist. A large channel can take a little longer on its first import and may expose only part of its archive. [YouTube player reference](https://developers.google.com/youtube/iframe_api_reference) · [rss2json](https://rss2json.com/docs)

Sites that already set `VITE_YOUTUBE_API_KEY` can still use the Data API to page through larger catalogs. The public player also works when that key’s quota is exhausted.

## Organize channels and breaks

- Each video at the top level becomes a channel. Each subfolder becomes one channel, playing its videos and nested videos in natural filename order.
- The built-in rotation has 19 archival commercials and PSAs, with six from the 1970s, five from the 1980s, and eight from the 1990s. Choose a decade or turn breaks off for the current channel in **MENU**. Credits are under **Media credits**.
- To include your own spots, put them under `Commercials/1970s/`, `Commercials/1980s/`, or `Commercials/1990s/` in your video folder.
- In **MENU → Break interval**, choose how often commercials interrupt the current channel. Try **Every 30 seconds** on a short video, or choose **5, 15, or 30 minutes** for longer programs. The interval counts only time in the video. Changing it keeps your place, and any commercial break already playing finishes. The TV remembers the setting for each channel.
- Choose **Apply to all channels** beneath the interval to use it across the TV. New channels you add inherit it too. Each channel keeps its commercial decade or **Off** setting, and you can still adjust one channel afterward.
- **Automatic (20 min+)** is the default. Videos at least 20 minutes long get evenly spaced breaks in blocks of roughly 15 minutes. A 22-minute episode breaks at minute 11, and a 45-minute show breaks at minutes 15 and 30.
- A cue file takes precedence over the channel’s interval for that video. To choose exact times, place `Feature.breaks.json` beside `Feature.mp4`. For example, `{"cuePointsMs":[720000]}` sets a single break at minute 12. An empty list (`{"cuePointsMs":[]}`) keeps that program’s commercials between airings.

Turn the dial or use the arrow keys to tune. Type a channel number for direct tuning. Choose **MENU → Sample channels** to watch the examples and **MENU → My video channels** to return to your folder’s last channel. **M** mutes, **I** shows the current program, and **F** toggles full screen.

Tune to **01 · TV Guide** for live listings. Each of the three bundled video stations alternates between two shows. The **Now Showing** and **Up Next** listings scroll continuously beneath the preview, looping from the last channel back to the first. During commercials, the listing shows when the program starts or resumes. Move the pointer over a row to pause the scroll briefly. Click or tap to tune in, or use **↑ / ↓** to hold a station and **Enter** to watch. **Escape** resumes scrolling after a keyboard selection. The guide stays still when your device has reduced motion enabled.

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
