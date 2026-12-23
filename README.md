# Flood Lab

A 3D valley, a storm and 40 homes. Draw flood walls, make it rain and see where the water really goes. Plain JavaScript and WebGL, no libraries.

**Try it:** https://axiomyra.github.io/flood-lab/

## What it shows

A wall doesn't make water disappear. It sends it somewhere else. In the extreme storm:

| Flood wall | Homes flooded |
|---|---|
| None | 28 of 40 |
| 365 metres along the river only | 28 of 40, because the water goes round the end |
| 570 metres, joined to the hill | 7 of 40, 6 of them across the river |

In the heavy storm, the joined wall protects the town but floods 4 homes across the river instead of 2.

## Use it in your code

```js
const { Sim, valley, exampleWall } = require('./flood-lab.js');

const land = valley(), sim = new Sim(land, 'extreme'); // 'heavy', 'severe' or 'extreme'
exampleWall(land).forEach((p, i, all) => i && sim.build(...all[i - 1], ...p)); // or sim.build(x0, y0, x1, y1)
while (!sim.done) sim.step();
console.log(sim.flooded, 'homes flooded'); // 7
```

`flood-view.js` draws the valley in a browser.

## How it works

The land is 128 by 128 squares, each 5 metres wide. Each step works out the flow between neighbouring squares from slope, depth and friction, using the local inertial form of the shallow water equations (Bates, Horritt and Fewtrell, 2010). A home counts as flooded when the water beside it reaches 30 cm.

## Test it

```
node test.js
```

The tests check that still water stays still, walls don't leak, and no water appears or disappears during a storm.

## Limits

The valley, town and storms are made up, and the model has not been compared with a real flood. It leaves out drains, soaking into the ground, water flowing around buildings, and walls breaking. Use it for learning, not for planning flood defences or deciding whether a place is safe.

## Licence

MIT. Made by [Axiomyra](https://www.axiomyra.workers.dev).
