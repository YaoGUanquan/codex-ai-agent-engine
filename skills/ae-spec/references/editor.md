# 编辑与导出

在目标项目执行初始化脚本，例如传入 `order-review "订单审核"`。工作区生成在 `ae/spec/order-review/`。进入工作区执行 `npm install` 和 `npm run dev`，使用终端输出的循环地址。编辑器只绑定本机，`spec.json` 保存页、组件、热区、素材和批注。调整切换页或退出前，查看工具栏的保存状态。保存冲突时先复制未保存的文字，重新加载后合并。

左侧目录支持搜索、点击插入和拖入画布。拖空白框选，Shift/Ctrl/Command 点击多选，Alt 拖动时临时关闭吸附。Ctrl/Command 加 Z 撤销，Shift 加 Z 或 Y 重做，G 组合，Shift 加 G 解组，C/V 复制，Delete 删除。热区以组件内百分比定位，可在一个组件上添加多个。左右抽屉和弹窗由目标页面类型决定。点击预览可试玩已保存的版本。

批注默认按页显示。开启显示所有页面，可找到已删除页面的批注并重新绑定。页面规则组件包含交互、校验、状态与空态、权限和数据口径五项。

素材放在工作区的 `assets/` 中，由素材面板登记 ID 和路径。音视频、视频墙与图片占位可引用登记 ID。

目录扩展使用工作区 `catalog/` 下的一个小写文件名 `.js`，默认导出 `{id, label, props, render}`。ID 以 comp- 或 chart- 开头，props 是默认属性对象，render 接收 props 与可用素材函数。相同 ID 覆盖内置项。素材面板展示当前摘要，用户选择信任后才加载。信任表示允许该文件按当前用户权限在本地子进程运行，仅使用自己审阅过的扩展文件。渲染结果接受安全的 HTML/SVG 元素和属性，编辑与导出使用相同渲染逻辑。

先运行 `npm run check` 检查保存的工作区。用户确认当前修订后，执行 `npm run approve -- <修订号>` 和 `npm run export`。导出截图使用 Playwright 的 Chromium，可从工作区运行 `npx playwright install chromium`，或把环境变量 PROTOTYPE_CHROMIUM_CHANNEL 设为本机已有的 msedge 或 chrome。正式产物位于 `dist/revision-<修订号>/`。打开 spec.html 验证离线交互，查看 pages 中的 PNG/SVG、批注清单和 delivery.zip。
