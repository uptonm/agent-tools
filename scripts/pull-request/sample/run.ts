// First, because the tests' cases take the time when they're loaded.
import "./clock";

import { join } from "node:path";
import { runCommands } from "../output/run";
import { launchBrowser } from "../pictures/browser";
import { takePictures } from "../pictures/take";
import { startSample } from "./start";

/** Runs one version, and writes down what it shows: bun run.ts <its folder> <folder for the result> <browser> */
const [repo = "", out = "", browserPath] = process.argv.slice(2);

const sample = await startSample(repo);
try {
  const browser = await launchBrowser(browserPath);
  const shots = await takePictures(browser, sample, join(out, "pictures"));
  await browser.close();
  await sample.repair();
  const printed = await runCommands(sample);
  const { problems, unfit } = sample;
  await Bun.write(
    join(out, "shown.json"),
    JSON.stringify({ shots, printed, problems, unfit: [...unfit].sort() }),
  );
  for (const problem of [...problems, ...unfit]) console.log(problem);
} finally {
  await sample.stop();
}
