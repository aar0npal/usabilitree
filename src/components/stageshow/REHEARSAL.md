# Setup onboarding editor demos

The Tree and Tasks demos open directly on the inline editors. The old textarea,
version comparison and wipe are removed. These same demos still appear in the
November 3 Updates entry through `EditorDemo`.

Source compositions: the four existing UsabiliTree editor examples, retaining
their product rows, toolbar, answer chips, desktop popover and phone drawer.
The closest Stageshow motion reference is `reorder` for the retained row identity
and the space made around a carried row. The 5-second onboarding requirement
supersedes the skill's longer hero timing and payoff holds.

## Story and timing

- Tree: rename Business permits to Permits inline, add and name an item, then indent it with its toolbar,
  then carry Contact above About us without changing its depth or answer path.
- Tasks: add and write a task, open its tree picker, search, select Health
  services, then close the picker with the answer chip left in place.
- Each story plays for **5s of real time**, fade excluded. Scripts are timed for a
  4800ms cycle (490ms of it the fade out, hidden reset and fade in) and run at
  `speed` 0.862 (`EDITOR_DEMO_SPEED`), so every beat slows evenly and a full
  cycle takes about 5.57s. The stage computes the repeat boundary from the
  cycle's start, so script waits do not add a second fixed hold. The popup
  analytics report the real cycle length (`EDITOR_DEMO_CYCLE_MS`).
- The one-second dismissal delay, responsive selection at 768px, pause/resume
  and reduced-motion posters remain.

Measured in real-time Chromium recordings of the 5s-story version, from
successive fade starts (`data-replaying`), through a temporary page that rendered
this checkout's `EditorDemo`:

| Demo          | Cycle (fade included) | Story (fade excluded) | Recording duration |
| ------------- | --------------------- | --------------------- | ------------------ |
| Tree desktop  | 5.583–5.584s          | ≈5.0s                 | ≈17.5s             |
| Tree phone    | 5.583–5.584s          | ≈5.0s                 | ≈17.5s             |
| Tasks desktop | 5.583s                | ≈5.0s                 | ≈17.5s             |
| Tasks phone   | 5.583s                | ≈5.0s                 | ≈17.5s             |

The difference from the 5.568s target is browser scheduling at the loop
boundary. Each recording contains at least two full cycles. Desktop recordings
use a 760px viewport around the 720px dialog content width; phone recordings use
a 390px viewport and the 358px compact design. The reduced-motion posters were
captured with the earlier 4.8s version; the poster frames did not change.

## Movement fixes

The phone tree's `moved` flag used to change Contact from level 1 to level 3 on
release after a purely vertical drag. A later Indent tap changed it to level 4.
Its answer path also changed without that being a separate action. Contact now
keeps its level and path through the vertical reorder. Nesting the newly added
item still follows a visible Indent press. The desktop example also keeps
Contact at its original level and path; tasks only change their answer after
selection and do not reorder in this short story.

This incorrect phone state/rendering logic is also present in the skill's
original `examples/usabilitree-tree-editor-phone/index.tsx`. It is not caused by
the kit. Separately, the repo kit now disables child transitions during an
unwatched reset: otherwise a long child transition can still be returning to
its opening as the repeat fade comes back. The skill kit has the same unsnapped
reset implementation. Neither the skill nor its local patches were edited.

## Validation and captures

An isolated Vite page imported this checkout's actual `EditorDemo`, scenes,
playback clock and app styles; only Next's dynamic-loader adapter and public URL
were stubbed. No authenticated app, account, database or analytics endpoint was
used. All four videos are local MP4s, with PNG posters, under the requested
scratchpad `onboarding-videos/` (4.8s version) and `onboarding-videos-v2/`
(5s-story version) directories; none are committed.

- `npm run lint`: passes (existing warnings remain).
- `npm run format:check`: passes.
- `npm run types`: passes with no stale-build exception needed.
- `npm test`: 197 tests pass, including all study-access tests, responsive and
  pause tests, popup analytics/dismissal tests in jsdom and four scene regressions.
- Live pause held the scene unchanged and resume continued it.
- Inspected the four posters, contact sheets and marked states, including tree
  drags, the picker selection, and the repeat seam.

Film gate checks found no remaining never-intentional composition lines after
removing the redundant opaque comparison layer. The scanner still reports
**inconclusive motion coverage** because some rAF samples are 33–35ms apart.
Typing changes glyph width, search highlights change in place, a reorder changes
row gaps, and the hidden reset moves geometry: these produce scan candidates.
Those candidates were checked against the sheets and real-time recordings;
the scan does not prove the absence of a one-frame fault.

Not checked: authenticated setup/dashboard routes, physical devices,
Safari/Firefox, production bundle size, a separate fresh-eye review, or live
PostHog delivery. Analytics calls are mocked in tests. The temporary preview
server and browser tab are stopped after capture.
