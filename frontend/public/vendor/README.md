# Integrated animation scripts

These local scripts were downloaded from the four URLs supplied by the project owner and reviewed before integration. They are loaded in the landing page runtime only; the application continues to render if they fail to load.

| Supplied file | Local file | Purpose |
| --- | --- | --- |
| `0yrm14.js` | `gsap-3.15.1.min.js` | GSAP animation core |
| `ipf9v8.js` | `scroll-trigger-3.15.1.min.js` | GSAP ScrollTrigger plugin |
| `3n1ohu.js` | `split-text-3.15.1.min.js` | Accessible heading text splitting/animation |
| `7pytwf.js` | `lenis-lite.js` | Supplied lightweight Lenis-style wheel smoothing helper |

The three GSAP files retain their original copyright and license banners (GSAP 3.15.1, standard license). See https://gsap.com/standard-license/. The Lenis-lite source is the supplied custom implementation, not the full official Lenis package; it is limited to the landing page and is not used for touch scrolling.

SHA-256, in the same order as the table:

```text
3d1bea374ab1b703cc5c4105358eec63c4465efdc573931dc116e34a0a190c1b  0yrm14.js
b5bb360661f478f0ff6ffa11500d8ce5e2b6aaf6f7288237cdca3aac9548035a  ipf9v8.js
7b299a6b26b36fd5ce1c0712f31d6d25f98f9a9860778c2d3a78ce8f880f2edf  3n1ohu.js
03959f39e9ed556b71b1d04f59a3e8481b217fe22e84f18da3e20f9ed950ba16  7pytwf.js
```
