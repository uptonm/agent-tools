# CodeBlock

Highlighted code with line numbers and copy.

Set `plain` for terminal output. The tokenizer covers TypeScript, Rust, Go, Python and JSON.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `code` (required) | `string` |  |
| `title` | `string` |  |
| `lineNumbers` | `boolean` |  |
| `highlight` | `number[]` | Lines to tint |
| `plain` | `boolean` |  |
| `copy` | `boolean` |  |

## Example

```jsx
<div className="ls-demo col"><CodeBlock title="permissions.ts" highlight={[4]} code={"type Rule = {\n  tool: string;\n  // ask is the default\n  level: \"allow\" | \"ask\" | \"block\";\n  limit?: number;\n};\n\nexport const rules = await loadRules(\"calendar\", 30);"}/><CodeBlock plain lineNumbers={false} title="Terminal" code={"$ relay login\nOpen relay.example/device and enter 7QK-4MD"}/></div>
```
