import type { Tool } from "@agent-tools/internal";
import { addDomainTool } from "./add-domain";
import { removeDomainTool } from "./remove-domain";
import { verifyDomainTool } from "./verify-domain";

export const domainTools: readonly Tool[] = [
  addDomainTool,
  verifyDomainTool,
  removeDomainTool,
];
