# Bearing Shift

Serve the directory with `python3 -m http.server 8000` and open port 8000. Run `node --test` to check the mechanics.

## Robust field sign-off (scale uncertainty)

`SIGNOFF.md` is the sign-off report for the weighed beam with closed interval scale cards and the coupled total-scale card. The exact rational engine is `src/scalecard.mjs` (feasible-polytope vertex enumeration, robust reaction envelopes, real worst-case witnesses); its checks live in `test/uncertainty.test.mjs`.

- Browser workbench: open `signoff.html` (linked from the workshop header) to edit the scale cards and recompute the P4 vs J6 certification live.
- CLI report: `node scripts/signoff.mjs` (add `--json` for machine-readable witnesses, `--first-total` for the pre-amendment total card, or pass a cards JSON such as `examples/field-cards.json`).
- The certified one-move plan is `fit J` at socket 6 with cargo kept at (3,6,8) and zero glass moves; the app-replayable command chain is archived in `examples/signoff-j6-session.json` and `examples/signoff-j6-ledger.csv`.

Slide one load by one slot. The original bearing P starts in socket 4. Add a second bearing before sliding P or lifting a bearing. A single bearing must carry the total weight and withstand the signed torque. With two bearings, each carries its share of the load from the actual lever arms. A bearing may touch unloaded, but it cannot pull downward or carry more than its rating.

Every move checks the proposed state before changing the board. A refused move leaves the beam and move count intact. Put glass, coil and token in slots 3, 6 and 8 with one bearing installed at socket 5. The quick ticket uses the spare Q, and the original ticket keeps P. The practice routes can be replayed step by step through the move log and undo. The CSV contains the exact loads. Session files store the accepted commands so the workshop can replay them after reopening.
