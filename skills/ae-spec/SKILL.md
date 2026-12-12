---
name: ae-spec
description: 仅在点名 ae-spec 或 AE 可编辑原型时制作、评审或导出原型。Explicit requests for editable AE prototypes and offline delivery.
license: GPL-2.0-only
compatibility: Initializer needs Node.js 20 or newer. The generated Vue and Vite editor needs Node.js 20.19+ on the 20.x line or Node.js 22.12+. Image export needs local Chromium. Windows Slipwing verification is optional.
---

# 可编辑需求原型

围绕要验证的用户决策设计可编辑、可操作的本地原型。依据现有设计、目标设备和操作路径选择页面拆分、布局、组件和交互。仅评审时检查已有版本并反馈问题。制作或修订时复用工作区，首次创建才从项目根运行[初始化脚本](scripts/init.mjs)，传入工作区名和可选标题。按需查阅[编辑与导出](references/editor.md)。

- 在规格中记录主要操作和适用的异常状态。把校验、权限和数据口径写进对应页面规则，为需要验证的操作设置热区。待确认的问题留在页面批注里。
- 把编辑链接、起始页和可复查的操作路径交给用户。修订号以编辑器保存或检查命令为准。用户确认当前修订后，再执行正式导出。
- 优先使用项目已有浏览器 runner。Windows 本机可用 [浏览器验收](references/browser.md) 中的 Slipwing 适配器。只在临时数据或有明确授权的隔离目标中执行 browser 流程。
- 用户项目中的目录扩展由用户信任具体文件版本后启用。资源来源保留在工作区。交付的批注和截图只含用户准备交付的信息。
