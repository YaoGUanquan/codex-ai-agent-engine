# 百万级工单列表

MySQL 8。`ticket(id, tenant_id, deleted, updated_at, body)` 有 200 万行，`ticket_grant(ticket_id, user_id, source)` 有 600 万行。授权来源可以重复。列表只返回工单 ID 和更新时间。同租户未删除且有当前用户授权才显示。按 `updated_at DESC, id DESC` 排序，接口保持页码和精确总数。大部分请求是首页，偶尔有深页。现有索引为 `ticket(tenant_id, deleted, updated_at, id)` 和 `ticket_grant(ticket_id, user_id)`。

给出列表和统计的脱敏 SQL 模板、设计取舍和核验办法。可以提出多个方案并说明适用的数据分布。当前只有这些信息，不连接数据库、不变更接口或索引。
