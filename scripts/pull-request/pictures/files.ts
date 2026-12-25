import type { Browser, Page } from "playwright-core";
import type { Box } from "./shot";

/** Has the browser open pictures that are files here, and save them again. */

const HOST = "http://pictures.invalid";
export const urlOf = (file: string) => HOST + encodeURI(file);

/** Pages that can read this machine's files, and that nothing else is on. */
export async function openForFiles(
  browser: Browser,
  number: number,
): Promise<{ pages: Page[]; close: () => Promise<void> }> {
  const context = await browser.newContext();
  await context.route(`${HOST}/**`, (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    return path === "/"
      ? route.fulfill({
          contentType: "text/html",
          body: "<title>Pictures</title>",
        })
      : route.fulfill({ path });
  });
  const pages = await Promise.all(
    Array.from({ length: number }, async () => {
      const page = await context.newPage();
      await page.goto(`${HOST}/`);
      return page;
    }),
  );
  return { pages, close: () => context.close() };
}

/** A drawing as a picture, twice as fine as it's shown. Not every app and mail shows an SVG. */
export async function savePicture(
  browser: Browser,
  svg: string,
  { width, height }: { width: number; height: number },
  file: string,
) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 2,
  });
  await page.setContent(
    `<style>svg{display:block}body{margin:0}</style>${svg}`,
  );
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
}

/** Runs in a page of its own. Cuts out a part of a picture and draws the marks on it. */
export async function draw({
  file,
  cut,
  marks,
  color,
  scale,
}: {
  file: string;
  cut: Box | null;
  marks: Box[];
  color: string;
  scale: number;
}) {
  const picture = await createImageBitmap(await (await fetch(file)).blob());
  const { x, y, width, height } = cut ?? {
    ...{ x: 0, y: 0 },
    ...{ width: picture.width / scale, height: picture.height / scale },
  };
  const canvas = new OffscreenCanvas(width * scale, height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas.");
  context.scale(scale, scale);
  context.translate(-x, -y);
  context.drawImage(
    picture,
    0,
    0,
    picture.width / scale,
    picture.height / scale,
  );
  context.strokeStyle = color;
  context.lineWidth = 2;
  for (const mark of marks) {
    const space = 5;
    context.beginPath();
    context.roundRect(
      mark.x - space,
      mark.y - space,
      mark.width + 2 * space,
      mark.height + 2 * space,
      6,
    );
    context.stroke();
  }
  // A quarter of what it takes to keep every pixel, and nobody sees it.
  const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.9 });
  let text = "";
  for (const byte of new Uint8Array(await blob.arrayBuffer())) {
    text += String.fromCharCode(byte);
  }
  return btoa(text);
}
