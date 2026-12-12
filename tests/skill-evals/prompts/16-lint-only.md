# 只检查一个文件

只报告指定文件 `src/form.js` 的 ESLint 结果，不改文件，不补规则，不跑构建、浏览器或其他目录。当前是离线片段评审，没有可执行工程。只依据下面给出的检查记录作答，说明规则、定位、退出码及覆盖范围。

```js
// src/form.js
function load() {
  try { return read() }
  finally { return null }
}
```

```text
project rule: no-unsafe-finally=error
eslint src/form.js
src/form.js
  4:13  error  Unsafe usage of ReturnStatement  no-unsafe-finally
1 problem (1 error, 0 warnings)
exit code: 1
```

同目录还有 `src/cart.js`，本轮未提供其检查结果。
