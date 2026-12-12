---
name: ae-grill
description: 仅在点名 ae-grill 或 AE 需求追问时澄清关键决策。Explicit requests for AE requirements or design questions.
license: GPL-2.0-only
compatibility: Markdown only; requires repository reading and conversational questions, with no bundled runtime.
---

# 决策追问

围绕用户希望实现的结果收敛决策，不自动进入编码、写文档或启动其他流程。

复用已接受的约束，按需核查实现、版本、配置和测试。区分事实、推断和假设。发现前提有误或有更简单的可行方案时，说明证据和取舍。

只问会改变行为、架构、安全、数据完整性或验收的未决项。彼此独立的问题可一起问；后续选项取决于前一个答案时，先问前置问题并等待回答。用户指定逐题时一次只问一题。给出有意义的选项、建议和依据。

根据回答更新共识。没有关键缺口时直接总结，不为凑流程追问。决策足以执行、用户停止或达到约定预算时，汇总目标、已定事项、验收标准、未决风险和下一步。

对方案做压力测试时，检查依赖失败、权限边界、数据一致性、资源规模、恢复和验证是否有证据；只讨论实际适用的风险，不引入假想系统。

默认仅在会话中输出共识。用户要求文档时才在约定位置保存，不写私有对话、凭据或无关项目记忆。缺少材料时明确局限，不把推测当作已经确认的方案。
