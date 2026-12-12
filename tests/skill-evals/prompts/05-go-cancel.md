# 搜索中断后后台仍在工作

Go 1.22。`scan` 的调用方可以在读完前取消 `ctx` 并停止接收。`fetch` 支持上下文取消，保证取消后返回。保留串行顺序；原有协议在首次失败或取消时结束，不新增错误通道。

```go
func scan(ctx context.Context, ids []int, fetch func(context.Context, int) (string, error)) <-chan string {
    out := make(chan string)
    go func() {
        defer close(out)
        for _, id := range ids {
            value, err := fetch(context.Background(), id)
            if err != nil { return }
            out <- value
        }
    }()
    return out
}
```

给出最小修复和不依靠固定休眠的验证，确保消费方停止读取并取消后，获取数据和投递结果两个阶段都能退出。
