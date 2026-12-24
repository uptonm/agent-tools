# How the pictures were made

`app.jsx` has every page, made of the design kit's components, with sample data. `app.css` has the little that the kit leaves open. `site.html` is a made-up site for the before and after pictures.

```sh
bun install                                   # at the root, for React
sh next-designs/starting-work/source/build.sh /tmp/starting-work
node next-designs/starting-work/source/shoot.mjs /tmp/starting-work next-designs/starting-work/screens
```

`shoot.mjs` needs Playwright and its browser. A third argument takes only some pictures, such as `triggers,boris-1`.
