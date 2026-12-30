# Operation Ironhold in Game Hub

A trial: two party members play a PvP match over the hub's MoQ connection.

```
node tools/build-hub.mjs <path to a Game_Hub checkout>
```

makes `dist-hub/ironhold.webhapp`. The checkout must have the `realtime` service
(`poc/moq-realtime`), built libraries and the example DNA. In it, `yarn tool-dev-ironhold`
opens two hubs with the game installed.

- `start.mjs` is the first screen. A challenge and its answer are entries in the game's
  Holochain network, and hold the signed offers that the hub needs to connect two players.
  Nothing else goes through Holochain.
- `../index.html` then runs as it is, in a frame, with `transport=hub`. The host of the
  match is the player with the lower key, once the hub has verified both keys.
- `../multiplayer/hub-bridge.js` carries the match. Snapshots, inputs and pings may be lost;
  all else arrives in order.

Not done: results are not saved to Holochain, co-op is not offered, and the game borrows the
DNA of the hub's example tool. It needs one of its own before a release.
