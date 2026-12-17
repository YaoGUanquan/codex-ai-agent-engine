import com.sun.source.tree.*;
import com.sun.source.util.TreeScanner;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;

/** Follow row-derived values through local bindings and unambiguous same-class calls. */
final class RowFlow extends TreeScanner<Void, Void> {
    private static final Set<String> BATCH = Set.of("selectBatchIds", "selectByIds", "findAllById", "listByIds");
    private static final Pattern GUARD = Pattern.compile("(?i)\\b(lock|REQUIRES_NEW|Cacheable|forUpdate)\\b");
    private final DataLint lint;
    private final Function<Tree, DataLint.Site> site;
    private final Map<String, Boolean> receivers;
    private final Map<String, List<MethodTree>> methods;
    private final List<String> chain = new ArrayList<>();
    private final List<String> rows = new ArrayList<>();
    private final Set<String> derived = new HashSet<>();
    private boolean guarded;
    private Tree entry;
    private int budget = 25000;
    private int eager;

    RowFlow(DataLint lint, Function<Tree, DataLint.Site> site, Map<String, Boolean> receivers, Map<String, List<MethodTree>> methods) {
        this.lint = lint;
        this.site = site;
        this.receivers = receivers;
        this.methods = methods;
    }

    static Map<String, List<MethodTree>> index(ClassTree owner) {
        Map<String, List<MethodTree>> methods = new HashMap<>();
        for (Tree item : owner.getMembers()) {
            if (item instanceof MethodTree) {
                MethodTree method = (MethodTree) item;
                methods.computeIfAbsent(method.getName().toString(), key -> new ArrayList<>()).add(method);
            }
        }
        return methods;
    }

    void inspect(MethodTree method) {
        guarded = GUARD.matcher(method.toString()).find();
        chain.add(method.getName().toString());
        scan(method.getBody(), null);
        if (budget < 0) lint.emit("gap", "JAVA001", site.apply(method), "flow", "Row analysis budget exhausted.");
    }

    @Override public Void scan(Tree node, Void ignored) {
        if (node == null || --budget < 0) return null;
        return super.scan(node, ignored);
    }
    @Override public Void visitClass(ClassTree node, Void ignored) { return null; }

    private boolean row(Tree value) {
        if (value == null || derived.isEmpty()) return false;
        return Boolean.TRUE.equals(new TreeScanner<Boolean, Void>() {
            @Override public Boolean visitIdentifier(IdentifierTree id, Void unused) {
                return derived.contains(id.getName().toString());
            }
            @Override public Boolean reduce(Boolean a, Boolean b) { return Boolean.TRUE.equals(a) || Boolean.TRUE.equals(b); }
        }.scan(value, null));
    }

    private void bind(String key, Tree expression) {
        if (row(expression)) derived.add(key);
        else derived.remove(key);
    }
    @Override public Void visitVariable(VariableTree tree, Void unused) {
        scan(tree.getInitializer(), null);
        bind(tree.getName().toString(), tree.getInitializer());
        return null;
    }
    @Override public Void visitAssignment(AssignmentTree tree, Void unused) {
        scan(tree.getExpression(), null);
        bind(tree.getVariable().toString(), tree.getExpression());
        return null;
    }
    private void scoped(Runnable visit) {
        Set<String> saved = new HashSet<>(derived);
        boolean prior = guarded;
        visit.run();
        guarded = prior;
        derived.clear();
        derived.addAll(saved);
    }
    private void repeat(String name, Tree body, boolean batch, boolean uncertain) {
        scoped(() -> {
            rows.add(name);
            if (!batch) derived.add(name);
            guarded |= uncertain;
            scan(body, null);
            rows.remove(rows.size() - 1);
        });
    }
    @Override public Void visitEnhancedForLoop(EnhancedForLoopTree tree, Void unused) {
        scan(tree.getExpression(), null);
        String type = String.valueOf(tree.getVariable().getType());
        boolean batch = type.matches(".*(List|Collection|Set)<.*") || tree.getExpression().toString().contains("partition(");
        repeat(tree.getVariable().getName().toString(), tree.getStatement(), batch, tree.getExpression().toString().contains(".of("));
        return null;
    }
    @Override public Void visitForLoop(ForLoopTree tree, Void unused) {
        if (tree.getInitializer().size() != 1 || !(tree.getInitializer().get(0) instanceof VariableTree)) return super.visitForLoop(tree, unused);
        String index = ((VariableTree)tree.getInitializer().get(0)).getName().toString();
        repeat(index, tree.getStatement(), false, tree.getUpdate().toString().contains("+="));
        return null;
    }
    @Override public Void visitLambdaExpression(LambdaExpressionTree tree, Void unused) {
        scoped(() -> { guarded = true; scan(tree.getBody(), null); });
        return null;
    }
    @Override public Void visitMethodInvocation(MethodInvocationTree tree, Void unused) {
        ExpressionTree select = tree.getMethodSelect();
        String name = select instanceof MemberSelectTree ? ((MemberSelectTree)select).getIdentifier().toString() : select.toString();
        String target = select instanceof MemberSelectTree ? ((MemberSelectTree)select).getExpression().toString() : "";
        boolean terminal = name.matches("collect|toList|forEach|forEachOrdered|anyMatch|allMatch|findFirst|count");
        if (terminal) eager++;
        scan(select, null);
        if (!rows.isEmpty()) {
            if (target.isEmpty() || target.equals("this")) follow(tree, name);
            else if (BATCH.contains(name)) check(tree, target.replaceFirst("^this\\.", ""), name);
            else if (name.matches("add|addAll|put") && tree.getArguments().stream().anyMatch(this::row)) derived.add(target);
        }
        for (ExpressionTree arg : tree.getArguments()) {
            if (arg instanceof MemberReferenceTree && name.matches("forEach|map|flatMap")) {
                MemberReferenceTree ref = (MemberReferenceTree)arg;
                String receiver = ref.getQualifierExpression().toString();
                if (receivers.containsKey(receiver) && BATCH.contains(ref.getName().toString())) {
                    lint.emit("review", "DB011", site.apply(ref), ref.toString(), "Check whether this callback receives rows or bounded batches.",
                            List.of(), String.join(">", chain) + ">" + ref + "|" + site.apply(ref).line + "|1|callback");
                }
            } else if (arg instanceof LambdaExpressionTree && name.matches("forEach|forEachOrdered|map|flatMap|peek|filter|anyMatch|allMatch")) {
                LambdaExpressionTree fn = (LambdaExpressionTree)arg;
                if (fn.getParameters().size() == 1) repeat(fn.getParameters().get(0).getName().toString(), fn.getBody(),
                        target.contains("partition("), eager == 0);
            } else scan(arg, null);
        }
        if (terminal) eager--;
        return null;
    }
    private void follow(MethodInvocationTree call, String name) {
        if (chain.contains(name) || !methods.containsKey(name)) return;
        if (chain.size() > 8) { lint.emit("gap", "JAVA001", site.apply(call), "depth", "Helper depth limit reached."); return; }
        List<? extends ExpressionTree> args = call.getArguments();
        List<MethodTree> matches = new ArrayList<>();
        for (MethodTree method : methods.get(name)) if (method.getParameters().size() == args.size()) matches.add(method);
        if (args.stream().noneMatch(this::row)) return;
        for (MethodTree method : matches) scoped(() -> {
            Set<String> params = new HashSet<>();
            for (int i = 0; i < args.size(); i++) if (row(args.get(i))) params.add(method.getParameters().get(i).getName().toString());
            derived.clear();
            derived.addAll(params);
            guarded |= matches.size() > 1 || GUARD.matcher(method.toString()).find();
            Tree prior = entry;
            if (entry == null) entry = call;
            chain.add(name);
            scan(method.getBody(), null);
            chain.remove(chain.size() - 1);
            entry = prior;
        });
    }
    private void check(MethodInvocationTree call, String target, String name) {
        if (!receivers.containsKey(target) || call.getArguments().size() != 1) return;
        Tree arg = call.getArguments().get(0);
        if (arg.toString().contains(".subList(") || arg.toString().contains("partition(")) return;
        boolean linked = row(arg);
        if (!linked && rows.contains(arg.toString())) return;
        DataLint.Site location = site.apply(entry == null ? call : entry);
        String path = String.join(">", chain) + ">" + target + "." + name;
        String level = linked && receivers.get(target) && !guarded ? "error" : "review";
        lint.emit(level, "DB011", location, path + call, "Batch lookup inside repeated work. Collect keys across the page before querying.",
                List.of(), path + "|" + site.apply(call).line + "|" + rows.size() + "|" + rows.get(rows.size() - 1));
    }
}
