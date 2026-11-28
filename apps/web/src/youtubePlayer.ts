export interface Player {
  cueVideoById(id: string): void;
  getPlaylist(): string[] | undefined;
  getPlayerState(): number;
  getCurrentTime(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getOptions(module: "captions"): string[] | undefined;
  setOption(module: "captions", option: "track", value: Record<string, never>): void;
  getVideoUrl(): string;
  getDuration(): number;
  getVideoData?(): {video_id?: string; title?: string; isLive?: boolean; isUpcoming?: boolean};
  loadVideoById(options: {videoId: string; startSeconds: number}): void;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  getIframe(): HTMLIFrameElement;
  destroy(): void;
}
interface PlayerAPI {
  Player: new (element: HTMLElement, options: {
    width: string; height: string; videoId?: string;
    playerVars: {origin: string; playsinline: number; listType?: "playlist"; list?: string; autoplay?: 0; mute?: 1};
    events: {
      onReady(event: {target: Player}): void;
      onStateChange?(event: {data: number}): void;
      onApiChange?(): void;
      onError(event: {data: number}): void;
      onAutoplayBlocked?(): void;
    };
  }) => Player;
}
let loading: Promise<PlayerAPI> | undefined;

export function loadPlayerAPI() {
  const youtubeWindow = window as Window & {YT?: PlayerAPI; onYouTubeIframeAPIReady?: () => void};
  if (youtubeWindow.YT?.Player) return Promise.resolve(youtubeWindow.YT);
  if (loading) return loading;
  loading = new Promise<PlayerAPI>((resolve, reject) => {
    const script = document.createElement("script");
    const previous = youtubeWindow.onYouTubeIframeAPIReady;
    const timeout = setTimeout(fail, 15_000);
    function fail() {
      clearTimeout(timeout);
      script.remove();
      youtubeWindow.onYouTubeIframeAPIReady = previous;
      loading = undefined;
      reject(new Error("The YouTube player could not connect."));
    }
    youtubeWindow.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      youtubeWindow.onYouTubeIframeAPIReady = previous;
      if (youtubeWindow.YT?.Player) resolve(youtubeWindow.YT);
      else fail();
      previous?.();
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}
