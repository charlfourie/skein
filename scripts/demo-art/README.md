# Demo art

Original pictures drawn for the two demo projects (portraits, items and places). The
`.svg` files are the source; the `.webp` files beside them are what
`npm run make:demos` embeds in the demos, so regenerating the demos never depends on
how an SVG renders on your machine.

After editing an SVG, render it again at 256 × 256 and save it as WebP, for example:

```bash
rsvg-convert -w 256 -h 256 pip.svg -o /tmp/pip.png
cwebp -q 82 /tmp/pip.png -o pip.webp     # or any tool that writes WebP
npm run make:demos
```

The art is part of Skein and shares its licence (Apache 2.0).
