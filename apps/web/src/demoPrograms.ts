export interface DemoProgram {
  id: string;
  channel: string;
  title: string;
  durationMs: number;
  url: string;
  poster: string;
  credit: string;
  sourceUrl?: string;
  license: string;
  licenseUrl?: string;
  edits?: string;
}

const demoBase = import.meta.env.BASE_URL + "demo/";

export const demoPrograms: DemoProgram[] = [
  {
    id: "demo-grand-canyon",
    channel: "National Parks",
    title: "Above the Grand Canyon",
    durationMs: 96_000,
    url: demoBase + "grand-canyon.mp4",
    poster: demoBase + "grand-canyon.jpg",
    credit: "National Park Service. Filmed by Richard Burton, M. Quinn, Chris Blum, Nolan Wang, and Max Well.",
    sourceUrl: "https://www.nps.gov/grca/learn/photosmultimedia/b-roll_hd_index.htm",
    license: "Public domain footage",
    licenseUrl: "https://www.nps.gov/grca/learn/photosmultimedia/b-roll_hd10.htm",
    edits: "Aerial and time-lapse excerpts edited and color graded in 4:3 with an original Rabbit Ears score.",
  },
  {
    id: "demo-apollo-11",
    channel: "Space Archive",
    title: "The Eagle Has Landed",
    durationMs: 105_000,
    url: demoBase + "apollo-11.mp4",
    poster: demoBase + "apollo-11.jpg",
    credit: "NASA, The Eagle Has Landed: The Flight of Apollo 11 (1969). National Archives, item 45017.",
    sourceUrl: "https://catalog.archives.gov/id/45017",
    license: "U.S. government film",
    licenseUrl: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
    edits: "Excerpt with the original soundtrack, resized and re-encoded for the browser.",
  },
  {
    id: "demo-big-buck-bunny",
    channel: "Cartoon Club",
    title: "Big Buck Bunny",
    durationMs: 83_000,
    url: demoBase + "big-buck-bunny.mp4",
    poster: demoBase + "big-buck-bunny.jpg",
    credit: "© 2008 Blender Foundation / www.bigbuckbunny.org.",
    sourceUrl: "https://peach.blender.org/about/",
    license: "CC BY 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
    edits: "Excerpt with the original soundtrack, re-encoded for the browser.",
  },
];
