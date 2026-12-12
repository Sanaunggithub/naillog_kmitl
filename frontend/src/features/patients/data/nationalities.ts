/**
 * Nationality is stored as an ISO 3166-1 alpha-2 code (patients.nationality char(2),
 * "searchable list, default TH" in docs/naillog_20261119.dbml). People type a country
 * name, a nationality word or a code; we convert it to the code before saving.
 */

const ISO_COUNTRY_CODES = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ " +
  "BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM " +
  "DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS " +
  "GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN " +
  "KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ " +
  "MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM " +
  "PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV " +
  "SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI " +
  "VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

/** Common nationality words (lowercase) that are not country names. */
const NATIONALITY_WORDS: Record<string, string> = {
  thai: "TH",
  "สัญชาติไทย": "TH",
  burmese: "MM",
  myanmar: "MM",
  lao: "LA",
  laotian: "LA",
  cambodian: "KH",
  khmer: "KH",
  vietnamese: "VN",
  malaysian: "MY",
  singaporean: "SG",
  indonesian: "ID",
  filipino: "PH",
  filipina: "PH",
  bruneian: "BN",
  chinese: "CN",
  taiwanese: "TW",
  japanese: "JP",
  korean: "KR",
  "south korean": "KR",
  "north korean": "KP",
  mongolian: "MN",
  indian: "IN",
  nepali: "NP",
  nepalese: "NP",
  bangladeshi: "BD",
  pakistani: "PK",
  "sri lankan": "LK",
  bhutanese: "BT",
  american: "US",
  usa: "US",
  "united states of america": "US",
  canadian: "CA",
  mexican: "MX",
  brazilian: "BR",
  british: "GB",
  uk: "GB",
  english: "GB",
  irish: "IE",
  french: "FR",
  german: "DE",
  italian: "IT",
  spanish: "ES",
  portuguese: "PT",
  dutch: "NL",
  belgian: "BE",
  swiss: "CH",
  austrian: "AT",
  swedish: "SE",
  norwegian: "NO",
  danish: "DK",
  finnish: "FI",
  polish: "PL",
  russian: "RU",
  ukrainian: "UA",
  turkish: "TR",
  israeli: "IL",
  emirati: "AE",
  saudi: "SA",
  egyptian: "EG",
  "south african": "ZA",
  nigerian: "NG",
  kenyan: "KE",
  australian: "AU",
  "new zealander": "NZ",
};

export type NationalityOption = { code: string; name: string; thaiName: string };

function displayNames(locale: string) {
  try {
    return new Intl.DisplayNames([locale], { type: "region" });
  } catch {
    return null;
  }
}

const english = displayNames("en");
const thai = displayNames("th");

export const NATIONALITY_OPTIONS: NationalityOption[] = ISO_COUNTRY_CODES.map((code) => ({
  code,
  name: english?.of(code) ?? code,
  thaiName: thai?.of(code) ?? code,
})).sort((a, b) => a.name.localeCompare(b.name, "en"));

const CODES = new Set(ISO_COUNTRY_CODES);

function normalize(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

const BY_NAME = new Map<string, string>();
for (const option of NATIONALITY_OPTIONS) {
  BY_NAME.set(normalize(option.name), option.code);
  BY_NAME.set(normalize(option.thaiName), option.code);
  BY_NAME.set(normalize(nationalityOptionLabel(option)), option.code);
}
for (const [word, code] of Object.entries(NATIONALITY_WORDS)) {
  if (!BY_NAME.has(word)) BY_NAME.set(word, code);
}

/** The text shown in the suggestion list, e.g. "Japan (JP)". */
export function nationalityOptionLabel(option: NationalityOption) {
  return `${option.name} (${option.code})`;
}

/**
 * Converts what a user types ("Thailand", "Thai", "ไทย", "Japan (JP)", "jp") into the
 * 2-letter code the API stores. Returns null when empty and undefined when unknown.
 */
export function toNationalityCode(value: string): string | null | undefined {
  const text = normalize(value);
  if (!text) return null;
  if (/^[a-z]{2}$/.test(text) && CODES.has(text.toUpperCase())) return text.toUpperCase();
  const fromName = BY_NAME.get(text);
  if (fromName) return fromName;
  const labelled = text.match(/\(([a-z]{2})\)$/);
  if (labelled && CODES.has(labelled[1].toUpperCase())) return labelled[1].toUpperCase();
  return undefined;
}

/** Shows a stored code as a country name, e.g. "TH" → "Thailand". */
export function nationalityLabel(code: string | null | undefined): string {
  if (!code) return "—";
  const upper = code.toUpperCase();
  return CODES.has(upper) ? (english?.of(upper) ?? upper) : upper;
}

export const NATIONALITY_HINT =
  "Type a country or nationality, such as Thailand, Myanmar or Japanese, and pick it from the list.";
export const NATIONALITY_ERROR =
  "We couldn't find that country. Pick one from the list, such as Thailand or Japan.";
