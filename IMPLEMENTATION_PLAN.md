# Rabbit Ears browser TV implementation plan

**Release 1** turns a video folder on the viewer’s computer into a retro TV. **Release 2** lets someone host a folder and share a URL that works on phones and desktops. In both releases, turning on the TV means joining whatever is airing, including the middle of a commercial.

## From a folder to a channel dial

Give each loose video its own looping channel. A top-level subfolder becomes a station that plays its videos, including nested files, in natural filename order. For example, `TV/Late Movie.mp4` gets a channel, while `TV/Cartoons/01.mp4` and `TV/Cartoons/02.mp4` air back to back on another. Keep channel numbers stable across rescans. Reserve `TV/Commercials/1970s/`, `1980s/`, and `1990s/` for spots the viewer wants to add.

Frame the picture in a 4:3 CRT cabinet and preserve each video’s proportions. Give the set a Power button, channel dial, CH +/− and Mute. Let arrow keys step through channels and number keys tune directly. Briefly show the channel number and program title after tuning. Keep scanlines optional and respect reduced motion during channel changes.

## How channels keep time

Compile each channel into a repeating list of program and commercial segments. Each segment has a media ID, a source in-point and a duration in milliseconds. Persist the order and a start time for each channel. Give a new channel a stable starting offset so even its first viewer can arrive mid-program.

The pure TypeScript function `getOnAir(channel, nowMs)` takes elapsed time since the channel started, modulo the loop duration. It finds the segment containing that instant and adds the time elapsed within the segment to its source in-point. The result identifies the file, the position to seek to, and the wall-clock time of the next transition. Only the tuned channel needs a video player. [Browser media seeking](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/currentTime)

**Example.** A movie begins at 8:00 and breaks at 8:12 for two 30-second spots. Tuning in at 8:12:40 lands ten seconds into the second commercial. At 8:13 the movie resumes twelve minutes into the file. A viewer returning at 8:15 sees minute fourteen.

## Vintage commercial breaks

Start with one or two complete spots between programs. For a mid-program break, accept cue times alongside a video so the owner can choose a scene change. Select the spots when compiling the lineup, count their actual durations, and avoid immediate repeats when alternatives exist. Offer a mixed rotation favoring the 1970s and 1980s, plus single-decade choices for the 1970s, 1980s and 1990s. An empty eligible pool produces uninterrupted programming.

Ship a small starter collection as on-demand assets with the app. Record each spot’s title, year or decade, duration, source, reuse terms, and required credit. Choose clips with documented permission for bundling and hosted playback, including public-domain and appropriately licensed material. A first test spot is Seattle City Light’s 1987 *Reduce Your Chills and Cut Your Bills*. Credit Seattle Municipal Archives, item 5542, link the license, and note any edits. [Archive copy](https://www.flickr.com/photos/seattlemunicipalarchives/14497829102/) · [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)

For product advertising, start the clearance list with Coca-Cola’s *Hilltop* (1971), the Atari Video Computer System spot (1981), and Coca-Cola’s *Northern Lights* (1993). These archive records establish the period. Record reuse permission for a particular copy before adding it to the distributed pack. [Library of Congress Coca-Cola collection](https://www.loc.gov/loc/lcib/0101/cola_commercials.html) · [National Film and Sound Archive Atari spot](https://www.nfsa.gov.au/collection/item/atari-gaming-console-advertisement)

## Build order

1. **Prove the clock.** Start a strict TypeScript workspace with `packages/schedule` and a Vite/React viewer in `apps/web`. Drive a plain video element with two small channels and one break. Use Vitest with a supplied clock to test exact boundaries, return visits, source in-points after a break, and the loop wrapping back to the first segment.

2. **Connect the viewer’s folder.** Give the player a source interface that supplies a lineup, a clock, and a playable URL for a media ID. The local implementation reads files using a directory picker, with a directory file input as a fallback. Probe metadata with bounded concurrency, report unplayable files, and cache durations, channel numbers, and schedule revisions in IndexedDB. Reuse a directory handle when permission allows, or offer **Reconnect folder**. Create and release object URLs as the viewer tunes. [Browser folder access and permissions](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access)

3. **Ship the local TV.** Wire up the cabinet controls, commercial pack, and cue points. Recalculate the live position when media becomes ready, at each segment boundary, and after a tab wakes or playback stalls. Ignore load events from abandoned channel changes. If a scheduled file disappears, show a station card until the next boundary. Apply a changed channel lineup at an announced program boundary so an active show can finish.

4. **Add the remote host.** Build `apps/host` in Node.js and TypeScript. Point it at one media folder, index durations with ffprobe, and persist the compiled lineup across restarts. Serve the viewer, `GET /api/lineup`, an uncached `GET /api/time`, and `GET /media/:id` under one origin. Support HTTP byte ranges for seeking and prepare an H.264/AAC MP4 copy when a source needs conversion for mobile. The remote source estimates host time from a timed request and resynchronizes on reconnect. [FFprobe](https://ffmpeg.org/ffprobe.html) · [HTTP range requests](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests) · [Browser video formats](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Video_codecs)

5. **Release hosted viewing on phones.** Open the host URL and tap Power to start inline video with sound. Use `playsinline`, handle a rejected `play()` with a tap-to-resume control, and rejoin live after lock, app switching, or a network interruption. Put large touch controls below the screen in portrait and beside it in landscape. [WebKit inline video](https://webkit.org/blog/6784/new-video-policies-for-ios/) · [Browser playback permissions](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/play)

## Release checks

**Local desktop.** Import both a flat and a nested folder. Switch away for 90 seconds, return, refresh, and reconnect the folder. Each tune should match the clock. Rapid channel changes should leave one audible source. Use a short fixture with a mid-roll to verify the exact return frame within the player’s seek tolerance.

**Hosted mobile.** Use an actual iPhone in Safari, an Android phone in Chrome, and a desktop against the same host. Tune into a program and a break, rotate a phone, lock it, and interrupt its network connection. After buffering, all screens on the same channel should show the same segment. Target positions within one second, including after a host restart.
