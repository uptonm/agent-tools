# DiffView

A file’s changes, unified or side by side, with comments.

Pass a unified patch as text. Changed words are paired and marked by the component. Hover a line for the comment button. `comments` keys are `R` (new file) or `L` (old file) plus the line number. Added and removed lines differ by sign and edge bar as well as color.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `file` (required) | `string` |  |
| `path` | `string` |  |
| `patch` (required) | `string` | Unified diff text |
| `view` | `'unified' \| 'split'` |  |
| `comments` | `Record<string, node>` | { R28: <node/> } |
| `onComment` | `(line: string) => void` |  |
| `onExpand` | `(fold) => void` |  |
| `viewed` | `boolean` |  |
| `onViewed` | `(viewed: boolean) => void` |  |
| `defaultCollapsed` | `boolean` |  |
| `toolbar` | `boolean` |  |

## Example

```jsx
const patch="@@ -24,9 +24,11 @@ export function useTripSync(tripId: string)\n   const socket = useSocket();\n   const map = useMap();\n \n-  socket.on(\"reconnect\", () => {\n-    const trip = cache.read(tripId);\n-    setTrip(trip);\n+  socket.on(\"reconnect\", async () => {\n+    pending.current?.abort();\n+    pending.current = new AbortController();\n+    const trip = await fetchTrip(tripId, pending.current);\n+    setTrip(trip);\n   });\n \n   return trip;"; return <div className="ls-demo col"><DiffView file="useTripSync.ts" path="client/src/sync" patch={patch} onComment={()=>{}} onViewed={()=>{}} comments={{R28:<ListRow lead={<Avatar name="Sam Lee" size={20}/>} title={<span style={{fontWeight:450}}>Good. This stops an older snapshot from winning.</span>} trail={<Timestamp>5m</Timestamp>}/>}}/><DiffView view="split" file="useTripSync.ts" path="client/src/sync" patch={patch}/></div>
```
