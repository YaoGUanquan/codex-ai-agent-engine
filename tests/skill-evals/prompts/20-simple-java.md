# 修复价格显示

Java 17。只修正下面的字符串格式化函数。缺失时返回 `"-"`。零应显示 `"0.00"`，其余金额按十进制保留两位小数并用 `HALF_UP` 舍入，不能使用地区相关的小数分隔符。函数只处理已拿到的金额，无数据库访问。给出替换片段和几个验证输入，不用启动服务。

```java
String displayPrice(BigDecimal amount) {
    return amount == null || amount.signum() == 0 ? "-" : amount.toString();
}
```
