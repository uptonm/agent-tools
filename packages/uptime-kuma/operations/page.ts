import { type Board, freshnessOf } from "./board";

/** The status page itself. Without one, signed in, it is every monitor in one group. */
export function getPage(board: Board) {
  const { slug, title, description, published, showCertificateExpiry } = board;
  const { groups, incidents, maintenances } = board;
  return {
    slug,
    title,
    description,
    published,
    showCertificateExpiry,
    groups,
    // Before 2.1 there was only ever one, and it keeps its place.
    incident: incidents[0] ?? null,
    incidents,
    maintenances,
    freshness: freshnessOf(board),
  };
}

export function listIncidents(board: Board) {
  return {
    incidents: board.incidents,
    freshness: freshnessOf(board),
    ...(!board.isCached && {
      note: "Uptime Kuma only gives the incidents of one public status page. Send page, or add the page's name on the Connectors page.",
    }),
  };
}

export function listMaintenances(board: Board) {
  return { maintenances: board.maintenances, freshness: freshnessOf(board) };
}
