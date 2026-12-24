# Kbd

A keyboard shortcut.

Separate keys with spaces. `then` marks a sequence.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `keys` (required) | `string \| string[]` |  |
| `plain` | `boolean` | No key outline |

## Example

```jsx
<div className="ls-demo"><Kbd keys="⌘ K"/><Kbd keys="G then A"/><Kbd keys="⌥ ⇧ Q"/><Kbd keys="4" plain/></div>
```
