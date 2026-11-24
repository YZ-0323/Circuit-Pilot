# Circuit Pilot

An experimental Chrome extension for planning, inspecting, and building circuits in Tinkercad. Describe a circuit, review its components, wiring, and code, then let a vision model operate the editor one step at a time.

Version 0.1.0. All built-in interface text, prompts, examples, and wiring references are in English. The extension runs without Node.js, Python, or a separate proxy server. Cloud and local models connect through OpenAI-compatible Chat Completions endpoints.

## Installation

1. Extract the ZIP and keep the `Circuit_Pilot` directory intact.
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Select **Load unpacked** and choose `Circuit_Pilot/extension`, the directory containing `manifest.json`.
4. Pin Circuit Pilot, sign in to Tinkercad, open a Circuits editor, and click the extension icon to open the side panel.

The target URL ends with `/editel`, such as `https://www.tinkercad.com/things/PROJECT_ID/editel`. Project showcase pages, the 3D editor, and Codeblocks are not supported targets.

The manifest requires Chrome 120 or later. Use a supported desktop Chrome version. Keyboard shortcuts are designed for Windows and Linux; macOS editing shortcuts have not been validated. Managed browsers may restrict unpacked extensions or debugger access.

## Model connection

Enter the endpoint, model ID, and optional API key under **Model connection**. Click **Save connection**, allow access to that endpoint, and click **Test connection**.

| Service | API endpoint | API key | Model ID |
| --- | --- | --- | --- |
| Cloud or proxy service | Provider HTTPS base URL, such as `https://api.example.com/v1` | As required by the provider | Exact model name from the service |
| Ollama | `http://localhost:11434/v1` | Usually empty | Installed model with image support |
| LM Studio | `http://localhost:1234/v1` | According to local authentication settings | Loaded model ID |
| LAN model | Your local server endpoint | According to service settings | According to service settings |

A full `/chat/completions` endpoint is also accepted. **Load** requests `/models`; enter the ID manually if the service does not expose that endpoint.

The service must accept standard `messages` and return `choices[0].message.content`. Images use base64 data URLs in `image_url` content. Native Anthropic `/messages`, Gemini endpoints, and Ollama `/api/chat` are not supported directly; use a compatible endpoint. No extra server translates protocols for you.

Inspection and automatic building require a model that supports images and follows JSON instructions. Selecting the image-support option does not add vision to a text-only model. The connection test checks text only; inspection sends an actual image.

Text-only models can answer wiring questions and generate plans. Disable **Model supports images** and uncheck **Use current circuit** before generating a plan.

Start the local service and load its model first. Requests can have a timeout up to 600 seconds, but actions reject observations older than 300 seconds and require a new capture. The extension omits `temperature` and `max_tokens` by default for compatibility. Enable JSON `response_format` only when the service supports it.

## Build a circuit

1. Open a blank Tinkercad circuit or a copy of an existing design.
2. Select **Build circuit** and describe the task, or choose the blinking LED, LED dimmer, or watering example.
3. Click **Generate build plan**. It uses the current viewport by default. You may attach a PNG, JPG, or WebP reference image up to 6 MB.
4. Review component values, power, pin connections, and code. Click **Run one step** to inspect a single action or **Start building** to continue automatically.
5. Each iteration captures the viewport, asks the model for one action, executes it, and captures again. Actions can search for and place components, identify pins, connect wires point by point, edit code, and run simulation.
6. The extension pauses at the action limit, which defaults to 40. Review the result before continuing another round.

Keep the editor tab and browser window in the foreground. Avoid manual edits, scrolling, or zooming while it runs. DevTools on the same tab may occupy the debugger connection. Chrome displays a debugger notice during control.

Click **Stop current task** or press **Alt + Shift + S** to stop. Closing the panel, switching tabs, navigating, or losing window focus also stops control. Stopping cancels model requests, releases pressed inputs, and disconnects the debugger. Completed edits remain; use Tinkercad undo to reverse them. Reloading the extension clears its in-memory plan and action history.

When the model reports completion, verify the actual circuit, pin labels, simulation messages, and program behavior. Model completion is not independent electrical validation.

## Inspection and wiring help

- **Inspect circuit** analyzes visible components, connections, issues, and uncertainty. The optional 60-second monitor repeatedly sends the viewport to the model and skips checks while another task is running.
- **Wiring help** searches built-in LED, potentiometer, motor, breadboard, button, and watering references. It also accepts questions for the model. Reference cards link to original documentation.
- References are curated static material, not live web search. Check the relevant datasheet for specific components.
- Export plan and activity-log JSON files from the panel. Exports do not include API keys, screenshots, or browser configuration, but user task text and model notes may contain information you entered.

## Watering example

A potentiometer on A0 represents humidity from 0 to 100, and a DC motor represents the pump. The plan must include an appropriate driver and flyback diode. GPIO must not power the motor directly.

| Mode | Start watering | Stop watering |
| --- | --- | --- |
| Cactus | Humidity below 10 | Humidity at least 40 |
| Rose | Humidity below 30 | Humidity at least 90 |

Between thresholds, preserve the previous state. Turn the potentiometer manually to simulate humidity recovery. These are demonstration control rules, not calibrated sensor values or plant-care standards.

## Troubleshooting

| Problem | Action |
| --- | --- |
| Editor not found | Open your circuit editing page ending in `/editel`, then click Refresh. |
| Connection fails | Check service availability, port, saved permissions, Origin/CORS settings, and Chrome local network permissions. |
| Ollama returns 403 | Allow the specific `chrome-extension://EXTENSION_ID` origin according to Ollama documentation and restart the service. Internet exposure is unnecessary. |
| Image request returns 400 | Confirm model vision support and gateway support for data URL images. |
| Output is not JSON | Use a model that follows structured output instructions. Enable JSON mode if supported. |
| JSON mode returns 400 | Disable it. The extension still requests JSON as text and validates it locally. |
| Truncated output | Increase the service generation limit or reduce circuit complexity. |
| Debugger is occupied | Close DevTools or another extension controlling the same tab. |
| Incorrect coordinates or repeated clicks | Stop, inspect zoom and viewport state, and try single-step mode. Small or resized images can impair model positioning. |
| Components or wires were not placed | Stop, inspect manually, adjust the task, and generate a new plan. Small pins and obscured connections may be misread. |
| Code is not entered | Open and focus the text code editor. The extension refuses input when no editable field is focused. |

## Data and permissions

- `debugger` captures the circuit viewport and sends mouse and keyboard input. Control is restricted to the foreground Tinkercad circuit editor.
- `scripting` reads visible DOM labels, viewport information, and text-input focus. It does not read private Tinkercad circuit objects or an exact netlist.
- `sidePanel` and `storage` support the panel and settings. There is no remotely loaded JavaScript, CDN dependency, or telemetry.
- Tinkercad host permissions cover editor access. Model endpoint permission is requested when saving, testing, or loading models.
- The configured model receives task text, reference images when used, viewport screenshots, visible text, and recent activity. Requests go only to the configured endpoint.
- API keys use Chrome session storage by default. Selecting **Save API key in this browser** writes the key to local extension storage, which is not an operating-system password vault. Uncheck the option and save to remove the persistent key. Keys are not written into the page or exported logs.
- The extension does not sign in, share, publish, or delete an entire design for you.

## Validation and limitations

The automated suite contains 24 tests covering local HTTP requests, response formats, input ordering, coordinates, changed viewports, cancellation, and repeated-action protection. Static checks cover the MV3 manifest, JavaScript syntax, HTML bindings, resources, and CSP-safe rendering.

Live end-to-end building in a signed-in Tinkercad editor has not been validated. The implementation is experimental. Vision quality, browser behavior, accurate pin clicks, and simulation results require a live acceptance test. Screenshots and stop controls make failures observable and interruptible; they do not guarantee reliable automatic repair.

See `docs/TEST_REPORT.md` for the tested scope and a manual acceptance checklist.

## Development and packaging

The extension has no npm runtime dependencies. Use Node.js 22 or later for development:

```sh
npm test
npm run check
```

Package with the Python standard library:

```sh
python scripts/package.py
```

Share the generated ZIP beside the project directory. Packaging excludes Git history, virtual environments, editor settings, environment files, keys, logs, caches, and backups. Do not place real keys in source files. Filename exclusions cannot replace a review of newly added content.

`extension/panel.js` manages UI and the model loop. `lib/model.js` handles API requests; `lib/driver.js` executes browser actions; `lib/protocol.js` validates plans and actions; `lib/observer.js` reads the DOM; and `lib/knowledge.js` holds static wiring references.

## References

- [Chrome debugger API](https://developer.chrome.com/docs/extensions/reference/api/debugger)
- [Chrome Side Panel](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- [Chrome optional permissions](https://developer.chrome.com/docs/extensions/reference/api/permissions)
- [Ollama OpenAI compatibility](https://docs.ollama.com/api/openai-compatibility)
- [LM Studio OpenAI compatibility](https://lmstudio.ai/docs/developer/openai-compat)
- [Tinkercad Circuits](https://www.tinkercad.com/circuits)

This project is not affiliated with Autodesk or Tinkercad.
