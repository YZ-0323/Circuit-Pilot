# Validation record

Date: 2026-11-23. Version: 0.1.0.

## Automated checks

| Check | Result and scope |
| --- | --- |
| Node tests | 24 tests covering core logic, local HTTP, and mocked Chrome APIs |
| Static checks | Manifest, 8 JavaScript modules, HTML IDs, control bindings, icon paths, and CSP-safe rendering |
| Local HTTP service | Chat Completions POST, image messages, authentication, JSON mode, and model discovery |
| Input driver | CSS coordinates, high-DPI handling, segmented dragging, keyboard modifiers, and input release |
| Cancellation | Stop during dragging; reject changed tabs, navigation, unfocused windows, and stale observations |
| English conversion | English UI, errors, prompts, references, examples, and test expectations; decorative symbols removed |
| Packaging | Private configuration, Git history, environments, logs, and backups are excluded |

The tests use a local test server and mocked Chrome APIs. Passing them does not validate a real provider, browser interaction with Tinkercad, or vision-model pin accuracy. The static checker targets Node.js 22 or later; Node.js 20.9 requires an in-memory compatibility substitution for `import.meta.dirname`.

## Not verified

- Installation into the user Chrome profile.
- A real cloud API key or local vision model.
- Component placement, wiring, code entry, and simulation in a real Tinkercad design.
- Chrome Web Store review, signing, or publication.
- macOS editing shortcuts.

## Manual acceptance check

1. Open an empty Circuits editor and confirm the panel detects it.
2. Configure a real vision model, save the connection, and pass the text connection test.
3. Inspect the empty circuit and confirm the answer reflects the visible viewport.
4. Generate the blinking LED plan, review it, and run one step.
5. Confirm the target is correct, continue building, and verify LED, resistor, GND, and D13 connections.
6. Inspect the program, simulation state, and blinking behavior.
7. Stop during a drag or wait and confirm no later actions are sent.

Model-reported completion is not a substitute for these checks.
