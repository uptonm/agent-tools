import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

export const groups: readonly ApiGroup[] = [
  { name: "spotify/catalog", label: "Music catalog" },
  { name: "spotify/books-and-podcasts", label: "Podcasts and audiobooks" },
  {
    name: "spotify/library",
    label: "Saved music",
    careful: "Changes your library",
  },
  { name: "spotify/profile", label: "Your profile" },
  { name: "spotify/listening-history", label: "Listening history" },
  {
    name: "spotify/playlists",
    label: "Playlists",
    careful: "Others may see it",
  },
  {
    name: "spotify/covers",
    label: "Playlist covers",
    careful: "Others may see it",
  },
  {
    name: "spotify/player",
    label: "Playback and devices",
    careful: "Changes what plays",
  },
];

export const group: ApiConfig["group"] = ({ path }) => {
  if (path === "/me") return "spotify/profile";
  if (
    /^\/me\/(top|player\/(recently-played|currently-playing))(\/|$)/.test(path)
  )
    return "spotify/listening-history";
  if (/^\/me\/player(\/|$)/.test(path)) return "spotify/player";
  if (/^\/(?:me\/)?playlists(\/|$)/.test(path))
    return path.endsWith("/images") ? "spotify/covers" : "spotify/playlists";
  if (/^\/(?:me\/)?(audiobooks|shows|chapters|episodes)(\/|$)/.test(path))
    return "spotify/books-and-podcasts";
  if (/^\/me\/(library|albums|tracks|following)(\/|$)/.test(path))
    return "spotify/library";
  if (/^\/(albums|artists|tracks|search)(\/|$)/.test(path))
    return "spotify/catalog";
  throw new Error(`No Spotify group for ${path}.`);
};
