import { expect, test } from "bun:test";
import { meantBy } from "../apps/mcp/app/(modules)/connectors/meant-by";

const console = (host: string) => `https://${host}`;
const hub = (host: string) => `http://${host}:8090`;

test.each([
  ["192.168.1.1", console, "https://192.168.1.1"],
  [" https://192.168.1.1/ ", console, "https://192.168.1.1"],
  ["192.168.1.5", hub, "http://192.168.1.5:8090"],
  ["192.168.1.5:9000", hub, "https://192.168.1.5:9000"],
  ["unifi.home", console, "https://unifi.home"],
  ["http://[fd00::1]:8090", hub, "http://[fd00::1]:8090"],
])("%s is tried first as %p", (typed, addressOn, first) => {
  expect(meantBy(typed, addressOn)[0]).toBe(first);
});

test("an address copied from the browser is tried without its page, too", () => {
  expect(
    meantBy("https://10.0.0.1/network/default/dashboard?tab=1#top", console),
  ).toEqual(["https://10.0.0.1/network/default/dashboard", "https://10.0.0.1"]);
  expect(meantBy("10.0.0.1:9000", hub)).toEqual([
    "https://10.0.0.1:9000",
    "http://10.0.0.1:9000",
    "http://10.0.0.1:8090",
  ]);
});

test("a name and password in an address are left out", () => {
  expect(meantBy("https://me:secret@10.0.0.1", console)).toEqual([
    "https://10.0.0.1",
  ]);
});

test.each([
  "",
  "my router",
  "ftp://10.0.0.1",
  "javascript:alert(1)",
  "https://",
])("%p is no address", (typed) => {
  expect(meantBy(typed, console)).toEqual([]);
});
