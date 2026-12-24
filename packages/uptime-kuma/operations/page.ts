import { type Board, freshnessOf } from "./board";

/** The status page itself. Without one, signed in, it is every monitor in one group. */
export function getPage(board: Board) {
  const { slug, title, description, published, showCertificateExpiry } = board;
  const { groups, incident, maintenances } = board;
  return {
    slug,
    title,
    description,
    published,
    showCertificateExpiry,
    groups,
    incident,
    maintenances,
    freshness: freshnessOf(board),
  };
}

export function listIncidents(board: Board) {
  return {
    incidents: board.incident ? [board.incident] : [],
    freshness: freshnessOf(board),
    ...(!board.isCached && {
      note: "Uptime Kuma only gives incidents on its public status page. Add the page's name on the Connectors page to see them.",
    }),
  };
}

export function listMaintenances(board: Board) {
  return { maintenances: board.maintenances, freshness: freshnessOf(board) };
}
