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
    id: "demo-yellowstone-morning-fog",
    channel: "National Parks",
    title: "Yellowstone Morning Fog",
    durationMs: 62_963,
    url: demoBase + "yellowstone-morning-fog.mp4",
    poster: demoBase + "yellowstone-morning-fog.jpg",
    credit: "National Park Service, Yellowstone National Park. Minute Out In It: Morning Fog (2014), by Neal Herbert and Jennifer Jerrett.",
    sourceUrl: "https://www.nps.gov/media/video/view.htm?id=6E849522-3232-4269-B487-21DD8E7F4022",
    license: "U.S. government film",
    licenseUrl: "https://www.nps.gov/aboutus/disclaimer.htm",
    edits: "Complete short with its original field recording. Repackaged for streaming. Poster taken from the film.",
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
    id: "demo-hammer-feather-drop",
    channel: "Space Archive",
    title: "Apollo 15 Hammer-Feather Drop",
    durationMs: 82_825,
    url: demoBase + "hammer-feather-drop.mp4",
    poster: demoBase + "hammer-feather-drop.jpg",
    credit: "NASA, Apollo 15 (1971). Commander David Scott demonstrates the hammer and feather drop on the Moon.",
    sourceUrl: "https://nssdc.gsfc.nasa.gov/planetary/lunar/apollo_15_feather_drop.html",
    license: "U.S. government film",
    licenseUrl: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
    edits: "Complete demonstration with the original mission audio. Video re-encoded for streaming. Poster taken from the film.",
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
  {
    id: "demo-caminandes-gran-dillama",
    channel: "Cartoon Club",
    title: "Caminandes: Gran Dillama",
    durationMs: 146_048,
    url: demoBase + "caminandes-gran-dillama.mp4",
    poster: demoBase + "caminandes-gran-dillama.jpg",
    credit: "© 2013 Blender Foundation / www.caminandes.org. Directed by Pablo Vazquez, with music and sound by Jan Morgenstern.",
    sourceUrl: "https://studio.blender.org/projects/caminandes-2/",
    license: "CC BY 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
    edits: "Complete short, including its soundtrack, credits and license card. Resized and re-encoded for streaming. Poster taken from the film.",
  },
];
