# What the pictures are made from

`app.jsx` and `app.css` draw every page with the design kit in `packages/design-kit/export`. `sample/` has two specs, a report, two pictures and a page that lies. All of it is made up.

```sh
bun shoot.ts <path to chrome-headless-shell> [part of a picture's name, ...]
```

On Boris, put `flock /tmp/agent-tools-heavy.lock` in front. The two pages that agents made are shown in a real closed box, an `iframe` with `sandbox="allow-scripts"`.
