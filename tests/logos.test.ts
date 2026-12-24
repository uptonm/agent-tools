import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";

const LOGOS = `${import.meta.dir}/../apps/mcp/public/logos`;

test.each(connectors.map(({ service, label }) => ({ service, label })))(
  "$label has a logo, as a shape without a color",
  async ({ service, label }) => {
    const logo = await Bun.file(`${LOGOS}/${service}.svg`).text();
    expect(logo).toContain(`<title>${label}</title>`);
    expect(logo).not.toMatch(/style|class|fill="(?!none)|stroke|#|url\(/);
  },
);
