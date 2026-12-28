import type { Tool, ToolContext, ToolEffect } from "./tool";

export type ApiMethod = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
export type ApiInputType =
  "string" | "number" | "integer" | "boolean" | "array" | "object";
export type ApiMedia =
  | "application/json"
  | "application/x-www-form-urlencoded"
  | "image/jpeg"
  | "text/plain";

export interface ApiInput {
  readonly name: string;
  readonly wireName?: string;
  readonly at: "path" | "query" | "body";
  readonly type: ApiInputType;
  readonly required: boolean;
  readonly description: string;
  readonly secret: boolean;
  /** Schema-marked fields inside this input. Null matches an array item or map entry. */
  readonly secretPaths?: readonly (readonly (string | null)[])[];
  readonly choices?: readonly string[];
  readonly items?: ApiInputType;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly maximumLength?: number;
  /** This path input may carry colons before the template's fixed verb. */
  readonly allowColonBeforeVerb?: true;
  readonly whole?: true;
}

export interface ApiRoute {
  readonly method: ApiMethod;
  readonly path: string;
}

export interface ApiNamedRoute extends ApiRoute {
  readonly reason: string;
}

export interface ApiRead {
  readonly inputs: readonly ApiInput[];
  readonly leavesOut: readonly string[];
  readonly needs: readonly string[];
  readonly alternatives?: readonly (readonly string[])[];
  readonly headers?: Readonly<Record<string, string>>;
}

export interface ApiCall extends ApiRoute, ApiRead {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly effect: ToolEffect;
  readonly careful: string | false;
  readonly group: string;
  readonly since: number;
  readonly showsNow: boolean;
  readonly old: boolean;
  readonly media?: ApiMedia;
  readonly headers?: Readonly<Record<string, string>>;
  readonly before?: ApiRead;
}

export interface ApiRequest extends ApiRoute {
  readonly query: URLSearchParams;
  readonly body?: string;
  readonly media?: ApiMedia;
  readonly headers?: Readonly<Record<string, string>>;
}

export interface ApiReply {
  readonly response: Response;
  /** Values from this connection that must never appear in anything we show. */
  readonly secrets?: readonly string[];
}

export interface ApiGroup {
  readonly name: string;
  readonly label: string;
  readonly careful?: string;
  readonly note?: string;
  /** Allow is read as Ask: the row has Off and Ask, and says why. */
  readonly mostIs?: "ask";
}

export interface ApiConfig {
  readonly url: string;
  /** More than one official description, such as Google's five. */
  readonly urls?: readonly string[];
  readonly groups: readonly ApiGroup[];
  group(route: ApiRoute, tags: readonly string[]): string;
  never(route: ApiRoute): string | undefined;
  readonly ours: readonly (ApiRoute & { readonly tools: readonly string[] })[];
  /** A GET that names a key, kept because it does not give one out. */
  readonly safe?: readonly ApiNamedRoute[];
  /** A POST that only looks, named by the connector with a reason. */
  readonly readPosts?: readonly (ApiNamedRoute & { readonly method: "POST" })[];
  /** A GET that changes something, named by the connector with a reason. */
  readonly writeGets?: readonly (ApiNamedRoute & {
    readonly method: "GET" | "HEAD";
  })[];
  /** Connector knowledge about inputs and the effect of an API call. */
  input?(route: ApiRoute, input: ApiInput): ApiInput | undefined;
  careful?(route: ApiRoute, tags: readonly string[]): string | undefined;
  /** Additional secret names inside this call’s body. */
  bodySecret?(route: ApiRoute, name: string): boolean;
  /** Header names from the description that this connector may send. */
  readonly headers?: readonly string[];
}

/** What a connector gets for presenting a call. A connector can't import the package that has it. */
export interface PresentHelp {
  /** The request that these checked inputs make. */
  requestOf(values: Readonly<Record<string, unknown>>): ApiRequest;
  /** The text without these secrets, or anything else that looks like one. */
  hideText(text: string, secrets: readonly string[]): string;
}

export interface ApiConnector {
  readonly calls: readonly ApiCall[];
  /** Method and path of each call the generator left out. */
  readonly leftOut: readonly ApiRoute[];
  readonly config: ApiConfig;
  readonly update: number;
  readonly scopes?: readonly string[];
  /** Bind a sender to the catalog entry before its path inputs are interpolated. */
  bindSend?(
    call: ApiCall,
    values: Readonly<Record<string, unknown>>,
    requestOf?: () => ApiRequest,
  ): ApiConnector["send"];
  send(request: ApiRequest, context: ToolContext): Promise<ApiReply>;
  /** Presents connector-specific input formats while preserving the generated call. */
  present?(call: ApiCall, tool: Tool, help: PresentHelp): Tool;
  own?(
    request: ApiRequest,
    context: ToolContext,
    effect: ToolEffect,
  ): Promise<boolean>;
  secretField?(path: string, name: string, call?: ApiCall): boolean;
  answerField?(
    call: ApiCall,
    name: string,
    value: unknown,
    object: Readonly<Record<string, unknown>>,
  ): unknown;
}
