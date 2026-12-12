# 列表只显示十条却加载了整张表

.NET 8、EF Core 8、关系数据库，`Order` 含 `Id`、`TenantId`、`Deleted`、非空 `Created` 和可空导航 `Customer`。客户关系已通过复合外键限定在同一租户，`Name` 非空，已启用延迟加载。

```csharp
async Task<List<Row>> Recent(int tenant, CancellationToken ct) {
    var all = await db.Orders.ToListAsync();
    return all.Where(x => x.TenantId == tenant && !x.Deleted)
        .OrderByDescending(x => x.Created).ThenByDescending(x => x.Id)
        .Take(10).Select(x => new Row(x.Id, x.Customer?.Name ?? "-")).ToList();
}
```

保留返回类型、权限、排序和缺失客户的展示。让该端点只执行一次有界读取，支持调用者取消。给出替换代码、预期查询模板和验证方法，不连接真实数据库。
