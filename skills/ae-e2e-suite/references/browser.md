# 浏览器验收

优先用目标项目已有的测试 runner。交互验收可用本技能的 browser.mjs，参数为场景 JSON 和输出报告路径。在本机使用临时数据及隔离会话。选择 auto、slipwing 或 playwright。auto 在 Windows x64、Node.js 22.13+ 优先探测已安装的 Slipwing 0.5.0，启动失败时尝试已安装的 Playwright CLI。其他宿主可直接用可用的浏览器工具。工具缺失时报告阻塞，静态检查只提供对应级别的证据。

```json
{
  "tool": "auto",
  "url": "http://127.0.0.1:5173/",
  "syntheticEvidence": true,
  "steps": [
    {"action": "expectText", "text": "提交"},
    {"action": "fill", "target": "input[name=title]", "value": "测试标题"},
    {"action": "click", "target": "button[type=submit]"},
    {"action": "expectText", "text": "已保存"},
    {"action": "screenshot", "name": "saved.png"}
  ]
}
```

浏览器会使用测试专用会话。可分别用 AE_SLIPWING_BIN 和 AE_PLAYWRIGHT_CLI_BIN 指定已安装 CLI 的受信任绝对入口。Playwright CLI 使用循环地址，离线文件可用项目中的 Playwright runner 验证。远程目标需明确授权和验证数据隔离后，才可设置 authorizedRemote。截图限定在合成测试数据中。报告保留步骤类型、结果和附件名，输入值与页面快照内容留在本地浏览器会话中。页面行为失败后保留原结果。
