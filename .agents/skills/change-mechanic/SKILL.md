---
name: change-mechanic
description: Use when you edit `change` in bloodrush/run.blood, or anything else in the engine that decides how a state changes. Checks that live play, replay, and recordings still agree.
---

# Change a mechanic

1. Pick a neutral game from `tests/toys`, a start, and a short list of acts. Include a moment when something falls due.
2. Write a test that plays the acts and states the result you expect at one moment in the middle and at the end. Run it and watch it fail.
3. Edit `change` in `bloodrush/run.blood`, or whatever it calls. Keep the game's own rules in the game.
4. Check that three other ways lead to the same states: `run.at` for each moment, `Run.decode` of `run.encode()`, and a second run that gets the text of `encode_since` through `extend`.
5. Change one act in the test, and check that it fails at the first state that differs.
6. Run `blood check`, `blood lint`, and `blood test`. If you have to change a digest in `bloodrush/recording_tests.blood`, old recordings no longer play. Say so, and say why the change is worth it.
7. Report the acts, the states you saw, and each behavior that is different now.
