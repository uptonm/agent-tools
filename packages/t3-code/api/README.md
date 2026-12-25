# T3 Code API tools

`mcp-tools.json` is the source input for the shared generator. It holds the MCP names, advertised schemas and upstream annotations, one entry per line. The declarations are from the toolkits registered by `layerTools`. Each entry points to the declaration and handler at the commit in `description.json`. The schemas were exported with upstream’s `advertisedJsonSchema` by loading the declarations locally. [T3 Code v0.1.17 registry](https://github.com/pingdotgg/t3code/blob/7d83e0cad934e53da313b1e4e410695d9706669d/apps/server/src/mcp/McpHttpServer.ts#L1742)

The default outside-client registry has 67 entries. Upstream already hides `request_secret` from this session. `never.ts` keeps it forbidden even if a future release advertises it. The list uses the upstream defaults for feedback, thread groups and Home Widgets. It includes conditionally available forge tools and machine links. Two examples of advertised tools with stricter runtime requirements are `pull_request_list` and `t3_thread_handoff`, which require a calling thread in this release. The wrapper should pass back their refusal. [Upstream visibility rules](https://github.com/pingdotgg/t3code/blob/7d83e0cad934e53da313b1e4e410695d9706669d/apps/server/src/mcp/McpInvocationContext.ts#L218)

`groups.ts` assigns the column, effect and warning for every entry. Mixed tools such as `t3_queue`, `t3_pending_request`, `t3_thread_transfer`, `t3_thread_configure` and `t3_workflow` are Writes for all of their inputs. `t3_thread_read` is a Read for this connection because its acknowledgement branch requires a live calling thread. `orchestrator_capabilities` can refresh provider availability and model caches. The tool reads the resulting inventory. [Thread read handler](https://github.com/pingdotgg/t3code/blob/7d83e0cad934e53da313b1e4e410695d9706669d/apps/server/src/mcp/OrchestratorMcpService.ts#L4106)

Apply the shared output filter to the response and errors. The attachment upload’s `uploadUrl` and `relativeUrl` are signed upload credentials. Scheduled work can return a `webhookUrl`. Workflow hook paths can authorize a run. Mask those values and the MCP server configuration values under `env`, `headers`, `args` and `oauth`. Treat the server configuration input as secret and worker prompts, messages and answers as private. Keep the upstream connection token and transport metadata out of tools, tool inputs and Activity. [Signed attachment upload](https://github.com/pingdotgg/t3code/blob/7d83e0cad934e53da313b1e4e410695d9706669d/apps/server/src/assets/AttachmentUpload.ts#L69)

## Catalog checks

The eight local checks passed on the pinned input. Each change below was applied on its own to the test data, and the named test failed. The connector’s permission and dispatch checks run once the shared generator and runner are available.

| Deliberate change | Failing test |
| --- | --- |
| Change the fixture bytes | `pin matches the fixture bytes` |
| Drop a tool from the registry | `catalog matches the source's external profile` |
| Clear the exclusion list | `secret card stays excluded from the catalog` |
| Leave a tool out of the groups | `every tool has one permission group` |
| Mark `t3_pending_request` as a Read | `a tool with any changing action stays in Writes` |
| Remove the MCP settings warning | `every Write has careful words` |
| Remove the workflow hook filter | `credential-bearing results have explicit filters` |
| Mark a nonexistent input as secret | `privacy markers identify actual input fields` |
