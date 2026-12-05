# Circuit Pilot

面向 **Tinkercad / Wokwi** 的 Chrome 侧栏电路助手。描述需求，生成元件清单、逐线接线图、接线首尾表和代码；Wokwi 另可导出 `diagram.json`。天蓝、深蓝、白色界面，日常操作与 AI 配置分开。

版本 **0.2.0**。扩展无运行时依赖，无需代理服务器。

## 安装

1. 解压 `Circuit_Pilot_v0.2.0.zip`。
2. 在 Chrome 打开 `chrome://extensions`，启用开发者模式。
3. 选择“加载已解压的扩展程序”，打开 `Circuit_Pilot/extension`。
4. 固定扩展，点击图标打开侧栏。

需要 Chrome 120 或更高版本。升级后在扩展管理页点击“重新加载”；增加 Wokwi 访问权限时，按 Chrome 提示确认。

生成方案无需打开仿真器。参考当前画面、检查和自动搭建需要前台编辑器：

- Tinkercad：`https://www.tinkercad.com/things/PROJECT_ID/editel`
- Wokwi：`https://wokwi.com/projects/PROJECT_ID` 或 `https://wokwi.com/projects/new/arduino-uno`

项目展示页、账户页及 Tinkercad 3D 编辑器不属于可控制页面。

## AI 设置

进入独立的 **AI 设置** 页面，填写地址、模型及可选密钥。**保存配置** 才会更换工作台使用的连接；**测试连接** 与 **获取列表** 使用当前草稿，但不会保存或覆盖已启用的配置。

| 服务 | API 地址示例 | 密钥 |
| --- | --- | --- |
| 第三方 / 云端 API | `https://api.example.com/v1` | 按服务要求 |
| Ollama | `http://localhost:11434/v1` | 通常留空 |
| LM Studio | `http://localhost:1234/v1` | 按本地认证设置 |
| 局域网模型 | `http://192.168.1.10:1234/v1` | 按服务要求 |

连接使用 **OpenAI 兼容 Chat Completions** 协议。支持自定义 HTTPS 网关路径、完整 `/chat/completions` 地址、可选 Bearer 密钥、`/models` 列表、文本和图片内容。仅 localhost、回环和私有 IPv4 地址允许 HTTP；远端服务需 HTTPS。

原生 Anthropic Messages、Gemini 和 Ollama `/api/chat` 地址不能直接使用，需选择服务的兼容接口或兼容网关。Ollama 与 LM Studio 均提供兼容接口：[Ollama 文档](https://docs.ollama.com/api/openai-compatibility)、[LM Studio 文档](https://lmstudio.ai/docs/developer/openai-compat)。

- 文字模型可以生成方案、代码和回答接线问题，取消“支持图片输入”即可。
- 图片、检查和自动搭建需要模型本身支持图像；勾选选项不会增加模型能力。
- 测试连接只验证文字 API。模型列表不可用时，可手动输入模型 ID。
- 默认不发送 `temperature`、`max_tokens`；JSON 模式可选，超时可设为 20–600 秒。
- 本地服务需已启动并加载模型；浏览器的接口访问权限、Origin/CORS 和本地网络权限也需允许连接。

## 生成与导出

1. 在工作台选择 Tinkercad 或 Wokwi。
2. 描述电路，或选择 LED 闪烁、旋钮调光、自动浇水示例。
3. 默认从空白方案开始。需要参考现有画面时勾选“参考当前电路”；支持附加不超过 6 MB 的 PNG、JPG、WebP。
4. 点击“生成方案”，查看接线、元件、代码及验证步骤。
5. 点击“下载全部文件 .zip”，或展开“单独导出”。

| 文件 | Tinkercad | Wokwi | 内容 |
| --- | --- | --- | --- |
| `wiring.svg` | ✓ | ✓ | 逐线显示元件和引脚，导线编号与接线表对应 |
| `parts.csv` | ✓ | ✓ | 每个元件的 ID、名称、规格、数量 |
| `wiring.csv` | ✓ | ✓ | 导线编号、起点/终点元件与引脚、颜色、说明 |
| `sketch.ino` / 模型指定代码文件 | ✓ | ✓ | 完整代码；无程序的被动电路不生成代码文件 |
| `libraries.txt` | 按需 | 按需 | 依赖库名称；Wokwi 可按该文件加载 Arduino 库 |
| `instructions.md` | ✓ | ✓ | 搭建步骤、假设、验证事项 |
| `circuit-plan.json` | ✓ | ✓ | 任务和完整结构化方案 |
| `diagram.json` | — | ✓ | Wokwi 元件类型、属性、位置、引脚连接与导线路径 |

**接线图是引脚间的逐线示意，不是 Tinkercad 编辑器截图或真实元件摆放图。** 点击预览可打开完整 SVG。涉及面包板时，生成指令要求明确孔位和分段电源轨；实际搭建仍需核对模型给出的孔位。

所有公共导出来自同一份经过校验的方案。CSV 使用 UTF-8 BOM，并将可能被电子表格识别为公式的文本转义。ZIP 为标准无压缩 ZIP，可直接解压，无需第三方压缩库。

### Wokwi

把 `diagram.json` 与代码文件放入同一个 Wokwi 项目；有 `libraries.txt` 时一并添加。格式依据 [Wokwi diagram 文档](https://docs.wokwi.com/diagram-format) 和 [库文件文档](https://docs.wokwi.com/guides/libraries)。

导出前检查：

- 元件 ID 唯一、导线引用存在、每端都有 Wokwi 引脚映射；
- 元件类型、字符串属性、布局数值及导线路径格式；
- 重复接线、自连引脚和不支持的颜色；
- Uno、LED、电阻、电位器、滑动电位器、按钮的内置引脚表。

其他 `wokwi-*` / `board-*` 类型允许生成，但会显示“引脚需在 Wokwi 中核验”。格式校验不代表所有型号都存在或一定能仿真。需要额外自定义芯片资源的项目不在自动导出范围内。

Wokwi 的模拟电路支持有限。浇水示例用 LED 表示水泵开关状态，并明确说明这种替代；Tinkercad 示例则要求电机、驱动晶体管和续流二极管。不能将状态演示当作电机电气仿真。另见 [Wokwi 电阻限制](https://docs.wokwi.com/parts/wokwi-resistor)。

### Tinkercad

按 `parts.csv` 放置元件，按 `wiring.svg` / `wiring.csv` 逐条接线，再将代码粘贴到文本代码编辑器。生成的是搭建材料，没有声称可导入 Tinkercad 私有工程格式。

## 检查与自动搭建

- **检查**：分析当前画面的元件、连接、问题和不确定项。可启用每 60 秒检查，AI 设置页暂停定时检查。
- **接线问答**：文字回答与内置静态参考；参考不是实时网页搜索。
- **自动搭建**：生成方案后展开“在编辑器中自动搭建”，选择执行一步或连续搭建，默认最多 40 步。
- 当前编辑器必须与方案的平台一致。切换目标平台会清除旧方案，避免误用旧导出和操作。

自动搭建每次获取画面、请求一个动作、执行后重新观察。保持编辑器和浏览器在前台，不要同时手动编辑。DevTools 或其他调试器可能占用控制连接。

点击“停止任务”或按 **Alt + Shift + S** 停止。关闭侧栏、切换标签页、页面导航或窗口失焦也会停止操作；已完成的编辑保留，可在仿真器中撤销。计划和日志保留在当前侧栏会话，重新加载扩展后清空。

## 数据与权限

- `debugger` 捕获编辑器画面并发送输入；`scripting` 读取可见 DOM 标签和输入焦点。
- 不读取 Tinkercad / Wokwi 私有工程对象，也不宣称从画面获得精确网表。
- 任务、所选图片、画面及可见文字仅发送给配置的 AI 地址；无遥测或中转服务。
- 密钥默认只存在 Chrome 会话存储。勾选“在此浏览器保存密钥”会存入本地扩展存储；取消勾选并保存会移除持久密钥。
- 文件导出不包含扩展配置、密钥或截图；任务内容与模型回答可能包含用户主动输入的信息。
- 不自动登录、分享、发布或删除整个设计。

## 验证

`npm test` 的 35 项测试覆盖双平台识别、导出结构、引脚校验、SVG/CSV 转义、ZIP 完整性、实际本地 HTTP 请求、接口兼容行为与浏览器输入保护。静态检查覆盖 MV3、模块语法、HTML 绑定、资源和 CSP。

另用无窗口 Chrome 测试了工作台/设置分离、草稿与保存、两平台下载、错误映射、平台保护、检查、问答、文字模型无编辑器生成，以及 300/390/600 px 布局。该流程使用模拟 Chrome API 和本地测试模型，并不等于在真实仿真器中完成搭建。

**未使用真实第三方密钥或真实本地模型完成端到端仿真。** 生成的代码、未知元件和实际电气行为仍需在目标平台运行验证。详见 [测试记录](docs/TEST_REPORT.md)。

## 开发与打包

Node.js 20.9 或更高版本可运行现有检查；建议使用受支持的 Node.js LTS。

```sh
npm test
npm run check
npm run package
```

打包使用 Python 标准库，输出到仓库根目录 `Circuit_Pilot_v0.2.0.zip`，排除 Git、配置、密钥文件、日志、缓存、测试截图和历史 ZIP。

浏览器检查是可选开发工具，需已有 Playwright 与 Chrome/Chromium：

```sh
node scripts/smoke-ui.mjs /path/to/playwright/index.mjs /path/to/chrome
```

截图和下载样例写入 `outputs/ui/`，不会进入发布包。

- `extension/panel.*`：界面、配置、任务流程。
- `extension/lib/artifacts.js`：Wokwi diagram、SVG、CSV、代码和 ZIP 导出。
- `extension/lib/model.js`：云端与本地兼容接口请求。
- `extension/lib/protocol.js`：平台路由、方案与动作校验。
- `extension/lib/driver.js`：受限浏览器输入与停止保护。
- `extension/lib/prompts.js`：平台相关生成和操作指令。

本项目与 Autodesk、Tinkercad、Wokwi 无隶属关系。
