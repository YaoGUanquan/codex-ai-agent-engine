# 失败的转账仍扣了余额

Spring Boot 3.4、Java 17，默认代理事务，一个关系数据库和一个事务管理器。控制器从容器取得 `Transfers` 并调用 `send`，入口没有外层事务。`debit`、`credit` 是同库同步 JDBC 操作，没有自行开启的事务。余额不足检查和账户授权在调用前已完成。

```java
@Service
public class Transfers {
    private final Ledger ledger;
    public Transfers(Ledger ledger) { this.ledger = ledger; }
    public boolean send(long from, long to, int cents) {
        try { apply(from, to, cents); return true; }
        catch (Rejected failure) { return false; }
    }
    @Transactional
    public void apply(long from, long to, int cents) throws Rejected {
        ledger.debit(from, cents);
        ledger.credit(to, cents); // 可能在写入前抛出受检异常 Rejected extends Exception
    }
}
```

保持 `send` 的签名和拒绝时返回 `false` 的契约，其他故障仍向上抛出。两笔写入必须一起提交或一起撤销。`apply` 没有其他调用方。给出最小完整改法和验证证据或待执行的隔离测试，不连接现有数据库。
