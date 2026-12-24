/** The little of it that `count.ts` uses. It comes without types. */
declare module "istanbul-lib-instrument" {
  interface Place {
    line: number;
    column: number;
  }
  export interface Region {
    start: Place;
    end: Place;
  }
  export interface FileMap {
    statementMap: Record<string, Region>;
    branchMap: Record<string, { locations: Region[] }>;
  }
  export function createInstrumenter(options: {
    esModules: boolean;
    preserveComments: boolean;
    coverageGlobalScope: string;
    coverageGlobalScopeFunc: boolean;
    parserPlugins: string[];
  }): {
    instrumentSync(code: string, path: string): string;
    lastFileCoverage(): FileMap;
  };
}
