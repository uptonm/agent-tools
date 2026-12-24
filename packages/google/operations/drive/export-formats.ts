const OFFICE = "application/vnd.openxmlformats-officedocument";
const OPEN_DOCUMENT = "application/vnd.oasis.opendocument";

/** Short names for the formats Google can export to. */
const FORMATS: Record<string, string> = {
  pdf: "application/pdf",
  docx: `${OFFICE}.wordprocessingml.document`,
  xlsx: `${OFFICE}.spreadsheetml.sheet`,
  pptx: `${OFFICE}.presentationml.presentation`,
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  txt: "text/plain",
  rtf: "application/rtf",
  html: "text/html",
  md: "text/markdown",
  odt: `${OPEN_DOCUMENT}.text`,
  ods: `${OPEN_DOCUMENT}.spreadsheet`,
  odp: `${OPEN_DOCUMENT}.presentation`,
  epub: "application/epub+zip",
  json: "application/vnd.google-apps.script+json",
  zip: "application/zip",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  svg: "image/svg+xml",
};

export const FORMAT_NAMES = Object.keys(FORMATS).join(", ");

/** Takes a short name or a full MIME type. */
export function exportFormat(format: string) {
  const mimeType = FORMATS[format.toLowerCase()] ?? format;
  const known = Object.entries(FORMATS).find(([, mime]) => mime === mimeType);
  return { mimeType, extension: known?.[0] ?? "bin" };
}
