---
name: ae-spec
description: 用户明确要求 ae-spec 或 AE 可编辑需求原型时，把需求变成浏览器中可编辑和评审的原型，并在确认修订后导出。Use when explicitly asked for editable AE prototypes, annotations and offline delivery.
license: GPL-2.0-only
compatibility: Initializer needs Node.js 20 or newer. The generated Vue and Vite editor needs Node.js 20.19+ on the 20.x line or Node.js 22.12+. Image export needs local Chromium. Windows Slipwing verification is optional.
---

# 可编辑需求原型

将本次需求保存为一个可编辑、可试玩的本地原型。先检查目标项目和已明确的验收规则，复用已有工作区。首次从目标项目根运行 [初始化脚本](scripts/init.mjs)，传入工作区名和可选标题。按 [编辑与导出](references/editor.md) 启动、编辑、验收并交付。

- 在规格中记录页面、主要操作和适用的异常状态。把校验、权限和数据口径写进对应页面规则，按按钮添加热区。待确认的问题留在页面批注里。
- 把编辑链接、起始页和可复查的操作路径交给用户。修订号以编辑器保存或检查命令为准。用户确认当前修订后，再执行正式导出。
- 优先使用项目已有浏览器 runner。Windows 本机可用 [浏览器验收](references/browser.md) 中的 Slipwing 适配器。只在临时数据或有明确授权的隔离目标中执行 browser 流程。
- 用户项目中的目录扩展由用户信任具体文件版本后启用。资源来源保留在工作区。交付的批注和截图只含用户准备交付的信息。
