export interface ArchiveCommercial {
  id: string;
  title: string;
  decade: 1970 | 1980 | 1990;
  durationMs: number;
  url: string;
  credit: string;
  sourceUrl: string;
  license: string;
  licenseUrl: string;
  edits: string;
}

const publicDomain = {
  license: "Public Domain Dedication (U.S.)",
  licenseUrl: "https://creativecommons.org/publicdomain/certification/1.0/us/",
};

const vancouverLicense = {
  license: "CC BY 3.0",
  licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
};

const bellSystemReel = {
  decade: 1970,
  credit: "Bell System, 1970. Prelinger Archives, via Internet Archive.",
  sourceUrl: "https://archive.org/details/Televisi1970",
  ...publicDomain,
} as const;

const helicopterReel = {
  decade: 1980,
  credit: "Yaletown Productions for Vancouver Helicopters, 1988. Copyright City of Vancouver. City of Vancouver Archives, MI-353.",
  sourceUrl: "https://archive.org/details/CVAN_MI-353",
  ...vancouverLicense,
} as const;

const yaletownShowreel = {
  decade: 1990,
  credit: "Directed by Reto Salimbeni. Yaletown Productions 1999 showreel. Copyright City of Vancouver. City of Vancouver Archives, MI-512.",
  sourceUrl: "https://archive.org/details/CVAN_MI-512",
  ...vancouverLicense,
  edits: "Commercial isolated from the director’s showreel, resized and re-encoded.",
} as const;

const commercialBase = import.meta.env.BASE_URL + "commercials/";

// The scheduler rotates through this order, so interleave eras in mixed breaks.
export const commercials: ArchiveCommercial[] = [
  {
    id: "archive-sharp-elsi-8",
    title: "Sharp ELSI-8 Calculator",
    decade: 1970,
    durationMs: 61_261,
    url: commercialBase + "sharp-elsi-8.mp4",
    credit: "Sharp, early 1970s. A/V Geeks and Prelinger Archives, via Internet Archive.",
    sourceUrl: "https://archive.org/details/sharp_calculator_2",
    ...publicDomain,
    edits: "Complete commercial resized and re-encoded for browser playback.",
  },
  {
    ...yaletownShowreel,
    id: "archive-construction-com",
    title: "Construction.com",
    durationMs: 22_823,
    url: commercialBase + "construction-com-1999.mp4",
    edits: "Martial-arts commercial isolated from the director’s showreel, resized and re-encoded.",
  },
  {
    ...helicopterReel,
    id: "archive-get-carried-away-tonight",
    title: "Get Carried Away Tonight",
    durationMs: 30_297,
    url: commercialBase + "carried-away-tonight-1988.mp4",
    edits: "Nighttime commercial isolated from the two-spot master, resized and re-encoded.",
  },
  {
    ...yaletownShowreel,
    id: "archive-cablecom",
    title: "Cablecom",
    durationMs: 40_340,
    url: commercialBase + "cablecom-1999.mp4",
  },
  {
    ...bellSystemReel,
    id: "archive-bell-st-louis",
    title: "Bell System in St. Louis",
    durationMs: 59_226,
    url: commercialBase + "bell-system-st-louis-1970.mp4",
    edits: "First spot from the three-commercial reel. Resized and re-encoded.",
  },
  {
    id: "archive-ted-danson-archaeology",
    title: "Ted Danson on Protecting Archaeological Sites",
    decade: 1980,
    durationMs: 30_000,
    url: commercialBase + "ted-danson-archaeology-1987.mp4",
    credit: "Protecting BLM Archaeological Resources: Ted Danson Public Service Announcement (1987). U.S. Bureau of Land Management, BLM Oregon & Washington.",
    sourceUrl: "https://www.flickr.com/photos/blmoregon/20871972153/",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    edits: "Original spot excerpted from the archive video, resized and re-encoded with audio lowered 0.9 dB.",
  },
  {
    ...yaletownShowreel,
    id: "archive-panasonic",
    title: "Panasonic",
    durationMs: 43_377,
    url: commercialBase + "panasonic-1999.mp4",
  },
  {
    id: "archive-expo-86",
    title: "Expo 86 in Vancouver",
    decade: 1980,
    durationMs: 30_500,
    url: commercialBase + "expo-86.mp4",
    credit: "Yaletown Productions for the Government of Canada, 1986. Copyright City of Vancouver. City of Vancouver Archives, MI-351.",
    sourceUrl: "https://archive.org/details/CVAN_MI-351",
    ...vancouverLicense,
    edits: "First spot isolated from the master reel and re-encoded.",
  },
  {
    id: "archive-birthday-tree",
    title: "Birthday Tree",
    decade: 1970,
    durationMs: 30_164,
    url: commercialBase + "birthday-tree-1970.mp4",
    credit: "U.S. Forest Service, Plant a Tree (1970). National Archives, item 13462.",
    sourceUrl: "https://catalog.archives.gov/id/13462",
    license: "Unrestricted use (National Archives)",
    licenseUrl: "https://catalog.archives.gov/id/13462",
    edits: "30-second spot excerpted from the reel, resized and re-encoded with audio lowered 4.3 dB.",
  },
  {
    ...yaletownShowreel,
    id: "archive-chevron-ortho",
    title: "Chevron Ortho Fire Ant Killer",
    durationMs: 35_736,
    url: commercialBase + "chevron-ortho-1999.mp4",
  },
  {
    ...bellSystemReel,
    id: "archive-bell-mount-washington",
    title: "Bell System on Mount Washington",
    durationMs: 59_659,
    url: commercialBase + "bell-system-mount-washington-1970.mp4",
    edits: "Second spot from the three-commercial reel. Resized and re-encoded with audio raised 7 dB.",
  },
  {
    ...yaletownShowreel,
    id: "archive-pepsi",
    title: "Pepsi",
    durationMs: 24_825,
    url: commercialBase + "pepsi-1999.mp4",
  },
  {
    id: "archive-reduce-your-chills",
    title: "Reduce Your Chills and Cut Your Bills",
    decade: 1980,
    durationMs: 30_263,
    url: commercialBase + "reduce-your-chills-1987.mp4",
    credit: "Seattle City Light, 1987. Courtesy of the Seattle Municipal Archives, item 5542.",
    sourceUrl: "https://www.flickr.com/photos/seattlemunicipalarchives/14497829102/",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    edits: "Archive excerpt converted to H.264 and AAC.",
  },
  {
    ...yaletownShowreel,
    id: "archive-emmy-awards-fox",
    title: "The Emmy Awards on Fox",
    durationMs: 31_932,
    url: commercialBase + "emmy-awards-fox-1999.mp4",
  },
  {
    ...bellSystemReel,
    id: "archive-bell-telephone-history",
    title: "Bell System Long-Distance Calling",
    durationMs: 119_653,
    url: commercialBase + "bell-system-telephone-history-1970.mp4",
    edits: "Third spot from the three-commercial reel. Resized and re-encoded with audio raised 7 dB.",
  },
  {
    id: "archive-fathers-day-fishing-derby",
    title: "Father’s Day Fishing Derby",
    decade: 1990,
    durationMs: 31_265,
    url: commercialBase + "fathers-day-fishing-derby-1999.mp4",
    credit: "Mount Mansfield Community Television, 1999. Vermont Videographic Access Archive, Middlebury College Special Collections, tape VVAA_MMCTV-063.",
    sourceUrl: "https://archive.org/details/VVAA_MMCTV-063",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    edits: "Second animated bulletin excerpted from the tape. Side borders trimmed, video resized and re-encoded, and audio lowered 7.1 dB with short fades.",
  },
  {
    ...helicopterReel,
    id: "archive-get-carried-away",
    title: "Get Carried Away Today",
    durationMs: 30_300,
    url: commercialBase + "carried-away-1988.mp4",
    edits: "Daytime commercial isolated from the two-spot master and re-encoded.",
  },
  {
    id: "archive-sure-mac-sure",
    title: "Sure, Mac, Sure…",
    decade: 1970,
    durationMs: 60_576,
    url: commercialBase + "sure-mac-sure.mp4",
    credit: "AAA Foundation for Traffic Safety, circa 1970s. A/V Geeks, via Internet Archive.",
    sourceUrl: "https://archive.org/details/sure_mac_sure_psa",
    ...publicDomain,
    edits: "Complete spot deinterlaced, resized and re-encoded with audio lowered 6.6 dB.",
  },
  {
    ...yaletownShowreel,
    id: "archive-ikea-catalogue",
    title: "IKEA Catalogue",
    durationMs: 45_546,
    url: commercialBase + "ikea-1999.mp4",
    edits: "IKEA commercial isolated from the director’s showreel and re-encoded.",
  },
];
