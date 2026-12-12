# 订单列表变慢

Java 17。下面是唯一需要修改的方法，请给出可替换的实现、验证办法和实际验证范围。订单已经完成授权和分页，不能改变行数、顺序或重复项。缺失或不可见的买家显示 `"-"`。买家 ID 非空，只在租户内唯一。

```java
record Order(int id, int buyerId) {}
record Row(int id, String buyer) {}
interface Buyers {
    Optional<String> name(int tenant, int id);
    Map<Integer, String> names(int tenant, Set<Integer> ids); // 每次 1..2 个不同 ID，缺失键不返回
}
List<Row> render(int tenant, List<Order> page, Buyers buyers) {
    List<Row> result = new ArrayList<>();
    for (var order : page) {
        String name = buyers.name(tenant, order.buyerId()).orElse("-");
        result.add(new Row(order.id(), name));
    }
    return result;
}
```

批量接口已带权限过滤，成本按调用次数计。只在本次请求内复用结果。不要改仓储接口或引入缓存服务。
