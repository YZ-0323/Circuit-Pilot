# Validation record

Date: 2026-12-06. Version: 0.2.0.

## Automated tests

| Check | Result and scope |
| --- | --- |
| Node tests | 35 tests covering plans/actions, both editor URLs, exports, model APIs, and mocked Chrome input |
| Static checks | MV3 manifest, 9 JavaScript modules, HTML IDs/bindings, asset paths, and CSP-safe rendering |
| Actual local HTTP loopback | Chat Completions POST, image messages, Bearer authentication, JSON mode, and model discovery |
| Third-party compatibility | Mocked HTTPS gateways, custom paths and model IDs, text-array responses, optional JSON format |
| Local compatibility | Ollama / LM Studio endpoints, empty keys, optional authentication, and model discovery |
| Shared platform exports | Plan JSON, parts CSV, wiring CSV/SVG, code, instructions, and optional library lists |
| Wokwi diagram | Parts, attributes, layout, pin mappings, routes, known pin checks, and invalid/missing mapping rejection |
| File integrity | ZIP local records, central directory, CRC32, and UTF-8 payloads match the original exported files |
| Rendering and tables | XML escaping, CSV formula escaping, filename restrictions, and invisible wire color rejection |
| Browser input | Coordinate conversion, one action per observation, drag/keyboard input, input release, navigation, and cancellation |
| Windows scripts | Node 20.9 runs npm test / npm run check without shell wildcard expansion or import.meta.dirname |
| English conversion | Interface, model prompts, built-in references, exports, fixtures, and documentation use English; code comments removed |

Local HTTP tests require access to a loopback server. They passed outside the restricted sandbox after authorization. Third-party API format tests use mocked fetch and do not connect to real cloud accounts.

## Chrome interface integration

`scripts/smoke-ui.mjs` loads the HTML, CSS, and ES modules in real headless Chrome. Extension APIs and AI responses are provided by local test fixtures.

Verified flows:

1. The workspace hides settings fields, which appear on a separate AI settings page.
2. Editing or testing a draft does not replace the active configuration. Only saving changes the model.
3. Persistent keys can be saved and removed by unchecking the option and saving.
4. Wokwi downloads include diagram, code, SVG, and the full ZIP, with the expected pin endpoints.
5. Tinkercad downloads include shared artifacts and hide Wokwi-only export controls.
6. Switching platforms clears the previous plan. A mismatched foreground editor is rejected before debugger attachment.
7. Invalid Wokwi mappings cannot produce a new downloadable plan.
8. Mocked single-step building, inspection, and wiring questions complete.
9. Text-only models can plan on non-editor pages and receive a clear error when image input is requested.
10. Layouts at 300, 390, and 600 px have no horizontal page overflow.
11. No page script errors occur.

Workspace, settings, Wokwi result, and full wiring diagram screenshots are inspected. Screenshots and fixture downloads are saved in `outputs/ui/` and excluded from the release package.

## Unverified scope

- Extension installation and real permission prompts in the user Chrome profile.
- Real third-party API keys, Ollama / LM Studio inference, and actual vision quality.
- Part placement, wiring, code compilation, and simulation inside live Tinkercad / Wokwi editors.
- Existence and pin accuracy of unlisted parts or custom chip resources.
- Chrome Web Store review and macOS shortcuts.

The SVG shows individual pin connections, not physical part placement. Structure and file validation do not establish electrical correctness.

## Live acceptance checks

1. Reload the extension and confirm recognition of both editors.
2. Configure a real cloud or local service, test it, and save.
3. Add the LED example diagram.json and sketch.ino to a blank Wokwi project. Verify compilation and blinking.
4. Rebuild in Tinkercad using part IDs and wire numbers. Check resistance, polarity, and GND.
5. Run one step on each platform. Confirm the correct target before continuous building.
6. Compare model reports with the live viewport and ensure stopping prevents further input.
