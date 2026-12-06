# Circuit Pilot

A Chrome side-panel circuit assistant for **Tinkercad and Wokwi**. Describe a circuit to generate a parts list, a wire-by-wire diagram, a connection table, and code. Wokwi also supports `diagram.json` export. The sky blue, dark blue, and white interface separates everyday work from AI settings.

Version **0.2.0**. The extension has no runtime dependencies and needs no relay server. Interface text, prompts, references, examples, and documentation are in English. Source code contains no comments, and model instructions request code without comments.

## Installation

1. Extract `Circuit_Pilot_v0.2.0.zip`.
2. Open `chrome://extensions` in Chrome and enable Developer mode.
3. Select **Load unpacked** and open `Circuit_Pilot/extension`.
4. Pin the extension and click its icon to open the side panel.

Chrome 120 or later is required. After upgrading, click **Reload** on the extensions page. Accept the Chrome permission prompt for Wokwi access when shown.

Planning does not require an open simulator. Using the current viewport, inspecting a circuit, and automatic building require a foreground editor:

- Tinkercad: `https://www.tinkercad.com/things/PROJECT_ID/editel`
- Wokwi: `https://wokwi.com/projects/PROJECT_ID` or `https://wokwi.com/projects/new/arduino-uno`

Project showcase pages, account pages, and the Tinkercad 3D editor are not supported control targets.

## AI settings

Open the separate **AI settings** page and enter an endpoint, model, and optional key. Only **Save settings** changes the connection used by the workspace. **Test connection** and **Load list** use the current draft without saving or replacing the active configuration.

| Service | Example endpoint | API key |
| --- | --- | --- |
| Third-party / cloud API | `https://api.example.com/v1` | As required by the service |
| Ollama | `http://localhost:11434/v1` | Usually empty |
| LM Studio | `http://localhost:1234/v1` | According to local authentication settings |
| LAN model | `http://192.168.1.10:1234/v1` | As required by the service |

Connections use **OpenAI-compatible Chat Completions**. Custom HTTPS gateway paths, full `/chat/completions` URLs, optional Bearer keys, `/models` discovery, text, and image content are supported. HTTP is limited to localhost, loopback, and private IPv4 addresses; remote services require HTTPS.

Native Anthropic Messages, Gemini, and Ollama `/api/chat` endpoints cannot be used directly. Choose a compatible endpoint or gateway. Both Ollama and LM Studio provide compatible endpoints: [Ollama documentation](https://docs.ollama.com/api/openai-compatibility), [LM Studio documentation](https://lmstudio.ai/docs/developer/openai-compat).

- Text-only models can generate plans and code or answer wiring questions. Uncheck **Supports images**.
- Images, inspection, and building require actual image support in the model. Selecting the option does not add this capability.
- Connection testing checks the text API only. Enter the model ID manually when model discovery is unavailable.
- `temperature` and `max_tokens` are omitted by default. JSON mode is optional; the timeout can be set from 20 to 600 seconds.
- Start the local service and load a model first. Endpoint permissions, Origin/CORS settings, and browser local network permissions must also allow the connection.

## Generate and export

1. Select Tinkercad or Wokwi in the workspace.
2. Describe the circuit, or choose the blinking LED, LED dimmer, or watering example.
3. Plans assume a blank circuit by default. Select **Use current circuit** to include the viewport. You can also attach a PNG, JPG, or WebP reference image up to 6 MB.
4. Click **Generate plan** and review wiring, parts, code, and checks.
5. Click **Download all .zip**, or expand **Individual files**.

| File | Tinkercad | Wokwi | Contents |
| --- | --- | --- | --- |
| `wiring.svg` | Yes | Yes | Components and pins for each wire, numbered to match the connection table |
| `parts.csv` | Yes | Yes | Each part ID, name, value, and quantity |
| `wiring.csv` | Yes | Yes | Wire number, source/target components and pins, color, and notes |
| `sketch.ino` / model-selected code file | Yes | Yes | Complete code; passive circuits that need no program omit this file |
| `libraries.txt` | As needed | As needed | Library names; Wokwi can use this list to load Arduino libraries |
| `instructions.md` | Yes | Yes | Build steps, assumptions, and verification checks |
| `circuit-plan.json` | Yes | Yes | Task and complete structured plan |
| `diagram.json` | No | Yes | Wokwi part types, attributes, positions, pin connections, and wire routes |

**The wiring image shows individual pin connections, not a Tinkercad screenshot or physical part placement.** Click the preview to open the full SVG. Instructions require exact breadboard holes and split power rails when applicable; verify the generated hole assignments during assembly.

All shared exports come from the same validated plan. CSV files use a UTF-8 BOM and escape text that spreadsheets could interpret as formulas. The bundle is a standard uncompressed ZIP and requires no third-party compression library.

### Wokwi

Add `diagram.json` and the code to the same Wokwi project, including `libraries.txt` when provided. The format follows the [Wokwi diagram reference](https://docs.wokwi.com/diagram-format) and [library file documentation](https://docs.wokwi.com/guides/libraries).

Before export, the extension checks:

- Unique part IDs, valid wire references, and Wokwi pin mappings at both ends.
- Part type syntax, string attributes, numeric layout values, and wire route syntax.
- Duplicate connections, self-connected pins, and unsupported wire colors.
- Built-in pin tables for Uno, LED, resistor, potentiometer, slide potentiometer, and pushbutton.

Other `wokwi-*` / `board-*` types are accepted with a notice to verify their pins in Wokwi. Format validation does not prove that every model exists or simulates correctly. Projects requiring additional custom chip resources are outside automatic export support.

Wokwi has limited analog simulation. Its watering example explicitly uses an LED to represent pump state. The Tinkercad example requires a motor, driver transistor, and flyback diode. A state demonstration does not simulate motor electrical behavior. See [Wokwi resistor limitations](https://docs.wokwi.com/parts/wokwi-resistor).

### Tinkercad

Place the parts listed in `parts.csv`, connect them using `wiring.svg` / `wiring.csv`, and paste the code into the text code editor. These are build materials, not an importable private Tinkercad project format.

## Inspection and automatic building

- **Inspect** analyzes visible parts, connections, issues, and uncertainty. Optional checks run every 60 seconds and pause on the AI settings page.
- **Wiring help** provides model answers and built-in static references, without live web search.
- **Automatic building** is available after generation. Expand the editor build controls and choose one step or continuous building, with a default limit of 40 actions.
- The editor must match the plan platform. Switching the target platform clears the old plan to avoid using outdated exports or actions.

Each building iteration captures the viewport, requests one model action, executes it, and observes again. Keep the editor and browser in the foreground without simultaneous manual edits. DevTools or another debugger may occupy the control connection.

Click **Stop task** or press **Alt + Shift + S** to stop. Closing the panel, switching tabs, navigating, or losing window focus also stops control. Completed edits remain and can be undone in the simulator. Plans and logs remain in the current panel session and are cleared when the extension reloads.

## Data and permissions

- `debugger` captures the editor viewport and sends input. `scripting` reads visible DOM labels and input focus.
- The extension does not read private Tinkercad / Wokwi project objects or claim to recover an exact netlist from images.
- Tasks, selected images, screenshots, and visible text go only to the configured AI endpoint. There is no telemetry or relay service.
- Keys stay in Chrome session storage by default. **Save key in this browser** enables persistent extension storage. Uncheck it and save to remove the persistent key.
- Exports exclude extension settings, keys, and screenshots. Tasks and model answers can contain information the user entered.
- The extension does not log in, share, publish, or delete whole designs automatically.

## Validation

The 35 tests in `npm test` cover both editor routes, export structures, pin validation, SVG/CSV escaping, ZIP integrity, actual local HTTP requests, compatible API behavior, and browser input guards. Static checks cover MV3, module syntax, HTML bindings, resources, and CSP-safe rendering.

A headless Chrome check also exercises workspace/settings separation, drafts and saves, both platforms and downloads, invalid mappings, platform guards, inspection, wiring questions, text-only planning without an editor, and 300/390/600 px layouts. It uses mocked Chrome APIs and a local fixture model, rather than building in a live simulator.

**End-to-end simulation with real provider keys or real local models has not been verified.** Run generated code, unknown parts, and electrical behavior checks on the target platform. See the [test report](docs/TEST_REPORT.md).

## Development and packaging

The existing checks run on Node.js 20.9 or later. Use a supported Node.js LTS release.

```sh
npm test
npm run check
npm run package
```

Packaging uses the Python standard library and writes `Circuit_Pilot_v0.2.0.zip` to the repository root. Git data, private settings, key files, logs, caches, test screenshots, and older ZIP files are excluded.

The optional browser check requires an existing Playwright and Chrome/Chromium installation:

```sh
node scripts/smoke-ui.mjs /path/to/playwright/index.mjs /path/to/chrome
```

Screenshots and sample downloads are saved to `outputs/ui/` and excluded from the release package.

- `extension/panel.*`: interface, settings, and task flow.
- `extension/lib/artifacts.js`: Wokwi diagrams, SVG, CSV, code, and ZIP exports.
- `extension/lib/model.js`: cloud and local compatible API requests.
- `extension/lib/protocol.js`: platform routes, plan validation, and action validation.
- `extension/lib/driver.js`: restricted browser input and stop guards.
- `extension/lib/prompts.js`: platform-specific generation and action instructions.

This project is not affiliated with Autodesk, Tinkercad, or Wokwi.
