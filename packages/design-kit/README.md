# Design kit

Mike's design system, and what every page is made of. [The export README](export/README.md) has the rules for color, type, space and words, and each component has a page with its props and an example. The app can't use the export as it is, because it's one script for a browser that has React on `window`. The [build script](build.ts) writes the same components as a module with our React, their types, and the tokens, styles and fonts in one stylesheet to [built/](built).

## Take in a new export

1. Replace everything in `export/`.
2. Run `bun run build:kit`.
3. Look at what changed in `built/`, and at the pages.

Never edit `export/` or `built/` by hand: a test builds it again and compares. If the export is made differently than before, `build.ts` stops and says where. If it brings other fonts or icons, check that their [licenses](licenses) still fit.

## Use it

```tsx
import { Button, Card } from "@agent-tools/design-kit";
```

- The components run on the server and in the browser, so a server component can use them, but only pass them what can be sent: no functions.
- `Field`, `DropdownMenu` and `Popover` change the element they are given. Put them and that element together in a client component.
- A button in a form needs `type="submit"`. `SegmentedControl`, `Select` and `RadioGroup` don't send their value with a form: put a hidden input next to them.
- [attributes.d.ts](attributes.d.ts) has the attributes that a component passes on but the export's types leave out. Add what you need there.
- The export calls itself unofficial, so nothing we name or show may present it as the product it was measured from.
