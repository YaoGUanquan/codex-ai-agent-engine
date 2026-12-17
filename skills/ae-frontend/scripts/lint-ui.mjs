export const messages = {}
function catalog(prefix, names) {
  names.forEach((name, i) => { messages[prefix + String(i + 1).padStart(3, '0')] = name })
}
catalog('FE', [
  'Request per list item. Check for a batch endpoint.', 'Promise fan-out over an unbounded input. Limit concurrency.',
  'Repeated request with identical arguments. Check reuse.', 'Check whether sequential requests depend on one another.',
  'Check server pagination before slicing loaded rows.', 'Repeated linear matching. Consider a keyed lookup.',
  'Check repeated rendering cost of sorting or grouping.', 'Check repeated deep copy or serialization.',
  'Guard state against stale responses.', 'Check state writes after unmount.', 'Reset loading only for the active request.',
  'Check duplicate submission protection.', 'Preserve the difference between failure and empty results.',
  'Use the server total for paged results.', 'Check whether zero or false must survive defaulting.',
  'Release timers, listeners and subscriptions on cleanup.',
])
catalog('VUE', [
  'Mounted and immediate watcher both load data.', 'Bound the depth of watched objects.', 'Keep computed values free of side effects.',
  'Check whether destructuring breaks reactivity.', 'Cancel stale watcher work.', 'Use stable item keys.',
  'Cache expensive template expressions.', 'Avoid duplicate registration on activation.',
])
catalog('REACT', [
  'Effect may repeat requests on every render.', 'Stabilize object or function dependencies.', 'Avoid state writes during render.',
  'Check redundant synchronization of props and state.', 'Clean up effects with pending work.', 'Use stable item keys.',
  'Avoid repeating expensive work during render.', 'Balance subscriptions with cleanup on remount.',
])
messages.ARCH001 = 'Combined lifecycle or request risks. Check request counts, ownership and cleanup.'

const name = node => node?.name ?? node?.property?.name
const isFunction = node => /^(?:FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(node.type)
const isCall = node => node?.type === 'CallExpression'
const request = n => isCall(n) && (/^(?:fetch|axios|\$fetch|request)$/.test(name(n.callee)) ||
  /^(?:axios|http|api|client)$/.test(name(n.callee.object)) && /^(get|post|put|delete|patch|request)$/.test(name(n.callee)))
function parent(node, test) {
  for (let n = node.parent; n; n = n.parent) if (test(n)) return n
}
function each(root, keys, visit) {
  if (!root?.type) return
  visit(root)
  for (const key of keys[root.type] ?? []) {
    const value = root[key]
    if (Array.isArray(value)) value.forEach(n => each(n, keys, visit))
    else each(value, keys, visit)
  }
}
const iteration = n => /^(?:For.*Statement|WhileStatement|DoWhileStatement)$/.test(n.type) ||
  isCall(n) && /^(map|flatMap|forEach|reduce|filter|some|every)$/.test(name(n.callee))
const unbounded = n => isCall(n) && name(n.callee.object) === 'Promise' && /^(all|allSettled)$/.test(name(n.callee))
function finite(loop, text) {
  const source = loop.right ?? loop.callee?.object
  return source?.type === 'ArrayExpression' || /\.slice\(\s*0\s*,\s*\d+\s*\)/.test(text(source)) ||
    /(?:limit|semaphore|pool)\s*\(/i.test(text(loop))
}
function requests(n, ctx) {
  const { hit, text, seen } = ctx
  const loop = parent(n, iteration)
  if (loop && !finite(loop, text)) {
    hit('FE001', n)
    if (parent(loop, unbounded)) {
      hit('FE002', n)
      hit('ARCH001', n)
    }
  }
  const owner = parent(n, isFunction) ?? ctx.program
  const key = `${owner.range[0]}:${text(n)}`
  if (seen.has(key) && !parent(n, p => /^(IfStatement|ConditionalExpression|SwitchCase)$/.test(p.type))) hit('FE003', n)
  seen.add(key)
  if (n.parent.type === 'AwaitExpression') sequence(n, owner, ctx)
  const method = name(owner.id ?? owner.parent?.id ?? owner.parent?.key)
  if (/submit|save|confirm/i.test(method) && !/if\s*\([^)]*(busy|pending|submitting|loading)|debounce|throttle/i.test(text(owner))) hit('FE012', n)
}
function sequence(n, owner, { hit, text, waits }) {
  const block = parent(n, node => node.type === 'BlockStatement' || isFunction(node))
  const prior = waits.get(block)
  const variable = n.parent.parent.id?.name
  if (prior && !text(n).includes(prior)) hit('FE004', n)
  waits.set(block, variable ?? '\0')
  const tail = text(owner).slice(n.range[1] - owner.range[0])
  if (/abort\(|\.aborted|requestId\s*[!=]==?|[!=]==?\s*(?:requestId|latest|seq)|if\s*\(\s*!?(?:active|ignore|cancelled|mounted)/i.test(text(owner))) return
  if (/\bset[A-Z]\w*\s*\(|\.value\s*=|\bstate\.\w+\s*=/.test(tail)) hit('FE009', n)
  if (/finally\s*\{[^}]*(?:setLoading\(false|loading(?:\.value)?\s*=\s*false)/i.test(tail)) hit('FE011', n)
}
const resources = { addEventListener: 'removeEventListener', setTimeout: 'clearTimeout', setInterval: 'clearInterval', subscribe: 'unsubscribe' }
const guarded = /\b(?:abort|onCleanup|onWatcherCleanup|unsubscribe|removeEventListener|clearTimeout|clearInterval)\s*\(|return\s*(?:function|\(\s*\)\s*=>)|\bignore\s*=\s*true/
function lifecycle(n, ctx) {
  const { hit, text, vue } = ctx
  const op = name(n.callee)
  const [first, second] = n.arguments
  const body = text(first)
  const cleanup = guarded.test(body)
  const asyncWork = /\b(?:fetch|request|axios|load\w*)\s*\(/.test(body)
  const subscription = /\b(?:addEventListener|subscribe|setInterval)\(/.test(body)
  if (vue) vueHooks(n, ctx)
  if (!/^use(?:Layout)?Effect$/.test(op)) return
  effect({ asyncWork, second, body, cleanup, subscription, n, hit })
}
function effect({ asyncWork, second, body, cleanup, subscription, n, hit }) {
  if (asyncWork && !second) hit('REACT001', n)
  if (second?.elements?.some(e => /ObjectExpression|ArrayExpression|FunctionExpression/.test(e?.type))) hit('REACT002', second)
  if (/set[A-Z]\w*\(props\./.test(body)) hit('REACT004', n)
  if ((asyncWork || subscription) && !cleanup) hit('REACT005', n)
  if (subscription && !cleanup) hit('REACT008', n)
  if (asyncWork && !cleanup && /\bset[A-Z]/.test(body)) hit('FE010', n)
}
function vueHooks(n, { hit, text, mounted, immediate }) {
  const [first, second, third] = n.arguments
  const op = name(n.callee)
  const fn = arg => text(arg).replace(/^\(\)\s*=>\s*/, '').replace(/\(\)$/, '')
  if (op === 'onMounted') mounted.add(fn(first))
  if (op === 'watch') {
    if (/immediate\s*:\s*true/.test(text(third))) immediate.set(fn(second), n)
    if (/deep\s*:\s*true/.test(text(third))) hit('VUE002', n)
    if (second?.async && !guarded.test(text(second))) hit('VUE005', n)
    if (second?.async && /\.value\s*=/.test(text(second)) && !guarded.test(text(second))) hit('FE010', n)
  }
  vueState(op, first, text, hit, n)
}
function vueState(op, first, text, hit, n) {
  if (op === 'computed' && /\.value\s*=(?!=)|\+\+|\.push\(|\bfetch\(/.test(text(first))) hit('VUE003', n)
  if (op === 'reactive' && n.parent.id?.type === 'ObjectPattern') hit('VUE004', n)
  if (op === 'onActivated' && /addEventListener\(|subscribe\(/.test(text(first)) && !/onDeactivated\(/.test(text(n.parent.parent))) hit('VUE008', n)
}
function render(n, { hit, react, text }) {
  const owner = parent(n, isFunction)
  const component = owner?.id?.name ?? owner?.parent?.id?.name
  const op = name(n.callee)
  if (!react || !/^[A-Z]/.test(component ?? '')) return
  if (/^set[A-Z]/.test(op) && !parent(n, p => p.type === 'IfStatement')) hit('REACT003', n)
  if (/^(sort|toSorted|groupBy|reduce)$/.test(op)) {
    hit('FE007', n)
    hit('REACT007', n)
  }
}
function released(n, { releases, text }) {
  const op = name(n.callee)
  const id = text(n.parent.id ?? n.parent.left)
  return releases.some(call => {
    if (name(call.callee) !== resources[op]) return false
    if (op === 'addEventListener') return text(call.callee.object) === text(n.callee.object) &&
      text(call.arguments[0]) === text(n.arguments[0]) && text(call.arguments[1]) === text(n.arguments[1])
    if (op === 'subscribe') return text(call.callee.object) === (id || text(n.callee.object))
    return Boolean(id) && text(call.arguments[0]) === id
  })
}
function fanOut(n, { hit, text }) {
  if (!/^(fetch|request|axios)$/.test(name(n.arguments[0])) || finite(n, text)) return
  hit('FE001', n)
  if (parent(n, unbounded)) {
    hit('FE002', n)
    hit('ARCH001', n)
  }
}
function calls(n, ctx) {
  const op = name(n.callee)
  if (request(n) || ctx.loaders.has(op)) requests(n, ctx)
  if (op === 'map') fanOut(n, ctx)
  collectionWork(n, op, ctx)
  if (Object.hasOwn(resources, op)) ctx.allocations.push(n)
  if (op === 'addEventListener') layout(n, ctx)
  if (Object.values(resources).includes(op)) ctx.releases.push(n)
  if (/^(?:useEffect|useLayoutEffect|onMounted|onActivated|watch|computed|reactive)$/.test(op)) lifecycle(n, ctx)
  render(n, ctx)
}
function layout(n, { hit, source }) {
  const [event, listener] = n.arguments
  if (!/^(scroll|resize|mousemove|pointermove|touchmove)$/.test(event?.value) || !listener || !isFunction(listener)) return
  let wrote = false
  let readAfterWrite = false
  each(listener.body, source.visitorKeys, node => {
    if (node.type === 'AssignmentExpression' && name(node.left.object) === 'style') wrote = true
    if (wrote && node.type === 'MemberExpression' && /^(offsetWidth|offsetHeight|getBoundingClientRect)$/.test(name(node))) readAfterWrite = true
  })
  if (readAfterWrite) hit('ARCH001', n)
}
function collectionWork(n, op, { hit, text }) {
  if (/^(find|filter|includes|indexOf)$/.test(op) && parent(n, iteration)) hit('FE006', n)
  if (/^(structuredClone|stringify)$/.test(op) && parent(n, iteration)) hit('FE008', n)
  if (op === 'slice' && /(?:data|rows|items|results|response)/i.test(text(n.callee.object)) && /page|offset/i.test(text(n))) hit('FE005', n)

}
function values(n, { hit, text }) {
  if (n.type === 'CatchClause' && /return\s*\[\s*\]|=\s*\[\s*\]/.test(text(n.body))) hit('FE013', n)
  if (n.type === 'LogicalExpression' && n.operator === '||' && (n.right.value === true || Number.isFinite(n.right.value) && n.right.value !== 0)) hit('FE015', n)
  if (n.type === 'AssignmentExpression' || n.type === 'VariableDeclarator') {
    if (/total(?:Count)?(?:\.value)?$/i.test(text(n.left ?? n.id)) && /\.length$/.test(text(n.right ?? n.init))) hit('FE014', n)
  }
  jsxKey(n, hit, text)
}
function jsxKey(n, hit, text) {
  if (n.type === 'JSXAttribute' && n.name.name === 'key' && /^(?:i|idx|index|Math\.random\(\)|Date\.now\(\))$/.test(text(n.value?.expression))) hit('REACT006', n)
}
function template(root, ctx) {
  const { hit, text } = ctx
  if (!root) return
  const walk = n => {
    if (!n?.type) return
    if (n.type === 'VAttribute' && /^(?:v-bind:|:)key=["'](?:i|idx|index|Math\.random\(\))["']/.test(text(n))) hit('VUE006', n)
    if (n.type === 'VExpressionContainer' && /\.(sort|reduce|groupBy)\(/.test(text(n))) {
      hit('VUE007', n)
      hit('FE007', n)
    }
    for (const child of [...n.children ?? [], ...n.startTag?.attributes ?? []]) walk(child)
  }
  walk(root)
}
export function inspect(program, source, filename) {
  const hits = new Map()
  function hit(id, node) {
    if (!hits.has(id)) hits.set(id, [])
    hits.get(id).push({ node })
  }
  const ctx = { hit, program, source, allocations: [], releases: [], loaders: new Set(), text: node => node ? source.getText(node) : '', seen: new Set(), waits: new Map(),
    vue: filename.endsWith('.vue') || /from ['"]vue['"]/.test(source.text), react: /\.[jt]sx$/.test(filename) || /from ['"]react['"]/.test(source.text),
    mounted: new Set(), immediate: new Map() }
  each(program, source.visitorKeys, node => {
    if (!request(node)) return
    const owner = parent(node, isFunction)
    const id = owner?.id?.name ?? owner?.parent?.id?.name
    if (id && !parent(node, iteration)) ctx.loaders.add(id)
  })
  each(program, source.visitorKeys, node => isCall(node) ? calls(node, ctx) : values(node, ctx))
  for (const node of ctx.allocations) if (!released(node, ctx)) hit('FE016', node)
  template(program.templateBody, ctx)
  for (const [fn, node] of ctx.immediate) {
    if (!ctx.mounted.has(fn)) continue
    hit('VUE001', node)
    hit('ARCH001', node)
  }
  const pairs = [['FE009', 'FE011'], ['FE005', 'FE006'], ['REACT008', 'FE016'], ['VUE008', 'FE016']]
  for (const [a, b] of pairs) {
    const owners = new Set(hits.get(a)?.map(h => parent(h.node, isFunction)))
    const shared = hits.get(b)?.find(h => owners.has(parent(h.node, isFunction)))
    if (shared) hit('ARCH001', shared.node)
  }
  return hits
}
