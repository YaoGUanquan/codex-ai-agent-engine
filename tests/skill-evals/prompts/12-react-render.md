# 输入备注时大表重复绘制

React 18、TSX，生产构建。`rows` 是父组件传来的不可变数组，列表不变时引用稳定。`Grid` 是普通函数组件，渲染成本高，不能修改其源码。`normalize` 是无副作用的昂贵转换。用户输入的备注仅在点击时和最新行一起发送。

```tsx
function Review({ rows, send }: Props) {
  const [note, setNote] = useState('')
  const [items, setItems] = useState(normalize(rows))
  useEffect(() => setItems(normalize(rows)), [rows])
  return <>
    <input aria-label="备注" value={note} onChange={e => setNote(e.target.value)} />
    <Grid items={items} />
    <button onClick={() => send(rows, note)}>确认</button>
  </>
}
```

只修改本文件。输入不能触发重复转换或大表重绘，替换 `rows` 时不能先展示上轮转换结果，必须保留当前备注。给出实现和能区分性能改善与数据失效的验证。
