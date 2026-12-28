# T3 Code API tools

The public T3 Code v0.1.17 outside-client registry lists 67 tools with its default settings. The pinned names, advertised inputs, declarations and handlers are in [openapi.json](openapi.json). `bun run api-tools t3-code` feeds that list into the shared generator through a local OpenAPI adapter. The generated methods describe intent to Agent Tools. The sender uses MCP `tools/call` for every operation. [Pinned registry](https://github.com/pingdotgg/t3code/blob/7d83e0cad934e53da313b1e4e410695d9706669d/apps/server/src/mcp/McpHttpServer.ts#L1742)

There are 18 Reads and 24 Writes. The table in [groups.ts](groups.ts) records the reviewed effect and careful words for each source entry. [config.ts](config.ts) applies the words and input restrictions during generation. Mixed tools such as the thread queue and pending requests are Writes. A thread read from this connector has no calling thread, so it only observes the target. Starting, messaging, configuring or answering a worker requires approval each time. Thread changes require a worker provider entry and a mode below Full access. Before dispatch, the connector verifies the worker and sends the mode ceiling to T3 Code. [Thread read and acknowledgement](https://github.com/pingdotgg/t3code/blob/7d83e0cad934e53da313b1e4e410695d9706669d/apps/server/src/mcp/OrchestratorMcpService.ts#L4106)

## Exclusions

| Tool                                                                                  | Reason                                                                                                             |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `request_secret`                                                                      | A password or key belongs in the service's own sign-in flow. This tool is excluded even if a server advertises it. |
| `t3_environment_link`, `t3_thread_handoff`                                            | Pairing another machine can expand what the connection reaches.                                                    |
| `t3_mcp_server_update`, `t3_environment_preferences_update`                           | The owner manages the machine's tools and defaults in T3 Code.                                                     |
| `t3_attachment_prepare_upload`, `t3_thread_send_attachments`, `t3_attachment_discard` | Attachments use T3 Code's own upload flow.                                                                         |
| `run_scheduled_task_now`, `write_pull_request_guides`                                 | The request lacks the worker settings needed for approval.                                                         |

[never.ts](never.ts) also records the calls that need a calling thread or Full access and the tool that starts a watch. The schedule tool can pause or delete existing work. The workflow tool can list or read runs and questions, or cancel a run. Hook credentials, workflow starts and signals stay in T3 Code. Agent calls run on the connected machine.
