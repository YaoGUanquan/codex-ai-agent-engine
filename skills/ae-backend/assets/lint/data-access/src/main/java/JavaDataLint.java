import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.Trees;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import javax.tools.Diagnostic;
import javax.tools.DiagnosticCollector;
import javax.tools.JavaFileObject;
import javax.tools.ToolProvider;

final class JavaDataLint extends TreePathScanner<Void, Void> {
    private static final Set<String> DATA_TYPES = Set.of(
            "com.baomidou.mybatisplus.core.mapper.BaseMapper", "com.baomidou.mybatisplus.extension.service.IService",
            "org.springframework.data.repository.CrudRepository", "org.springframework.data.repository.ListCrudRepository",
            "org.springframework.data.jpa.repository.JpaRepository", "org.springframework.jdbc.core.JdbcTemplate",
            "org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate", "java.sql.Connection",
            "org.apache.ibatis.annotations.Mapper");
    private static final Map<String, String> OPERATIONS = Map.ofEntries(
            Map.entry("selectById", "DB001"), Map.entry("selectOne", "DB001"), Map.entry("selectList", "DB001"),
            Map.entry("selectCount", "DB001"), Map.entry("findById", "DB001"), Map.entry("getById", "DB001"),
            Map.entry("existsById", "DB001"), Map.entry("getOne", "DB001"), Map.entry("queryForObject", "DB001"),
            Map.entry("queryForList", "DB001"), Map.entry("query", "DB001"), Map.entry("insert", "DB002"),
            Map.entry("save", "DB002"), Map.entry("updateById", "DB003"), Map.entry("update", "DB003"),
            Map.entry("deleteById", "DB004"), Map.entry("delete", "DB004"), Map.entry("removeById", "DB004"));
    private static final Set<String> BATCH = Set.of("selectBatchIds", "selectByIds", "findAllById", "listByIds",
            "saveAll", "saveBatch", "insertBatch", "batchUpdate", "deleteBatchIds", "deleteByIds", "deleteAllById");
    private static final Set<String> TERMINAL = Set.of("forEach", "forEachOrdered", "removeIf", "replaceAll");
    private static final Set<String> PIPELINE = Set.of("stream", "parallelStream", "filter", "map", "flatMap", "peek",
            "anyMatch", "allMatch", "noneMatch", "mapToInt", "mapToLong", "mapToDouble");
    private static final Set<String> MATCH = Set.of("contains", "indexOf", "lastIndexOf", "containsAll");
    private static final Pattern LIST_TYPE = Pattern.compile("(?:.*\\.)?(?:List|ArrayList|LinkedList|Collection)(?:<.*>)?");
    private static final Pattern COLLECTION_TYPE = Pattern.compile(
            "(?:(?:java\\.util(?:\\.stream)?|java\\.lang)\\.)?(?:[\\w]*(?:List|Set|Map|Collection|Queue|Deque)|Iterable|Stream)(?:<.*>)?");
    private static final Pattern GUARDED = Pattern.compile(
            "(?i)\\b(?:lock|forUpdate|computeIfAbsent|getVersion|setVersion|TransactionTemplate|REQUIRES_NEW|Version|Cacheable)\\b");
    private static final Pattern DISTINCT = Pattern.compile("\\.distinct\\(\\)");
    private static final Pattern MANY_READ = Pattern.compile("\\.(?:selectList|findAll|queryForList)\\(");
    private static final Pattern COLLECTION_BOUND = Pattern.compile(
            "\\.in\\([^,]+,\\s*((?:this\\.)?\\p{javaJavaIdentifierStart}\\p{javaJavaIdentifierPart}*)\\s*\\)");
    private final DataLint lint;
    private final Trees trees;
    private final CompilationUnitTree unit;
    private final Catalog catalog;
    private final SqlDataLint sql;
    private final MapperLint mapper;
    private final String file;
    private final Types types;
    private final Map<String, Integer> reads = new HashMap<>();
    private final Map<String, String> variables = new HashMap<>();
    private final List<String> loops = new ArrayList<>();
    private final List<String> collections = new ArrayList<>();
    private ClassTree owner;
    private Map<String, List<MethodTree>> methodIndex = Map.of();
    private Map<String, String> fields = Map.of();
    private String member = "<initializer>";
    private boolean guarded;
    private boolean distinct;
    private boolean manyRead;
    private int callbacks;
    private int uncertainCallbacks;
    private boolean transactional;

    private JavaDataLint(DataLint lint, Trees trees, CompilationUnitTree unit, Catalog catalog, SqlDataLint sql, MapperLint mapper) {
        this.lint = lint;
        this.trees = trees;
        this.unit = unit;
        this.catalog = catalog;
        this.sql = sql;
        this.mapper = mapper;
        file = lint.relative(Path.of(unit.getSourceFile().toUri()));
        types = new Types(unit);
    }

    private static final class Types {
        final Map<String, String> imports = new HashMap<>();
        final String namespace;

        Types(CompilationUnitTree unit) {
            namespace = unit.getPackageName() == null ? "" : unit.getPackageName() + ".";
            for (ImportTree entry : unit.getImports()) {
                String name = entry.getQualifiedIdentifier().toString();
                if (!entry.isStatic()) imports.put(name.substring(name.lastIndexOf('.') + 1), name);
            }
        }

        String resolve(String name) {
            String raw = name.replaceFirst("<.*", "");
            return raw.contains(".") ? raw : imports.getOrDefault(raw, namespace + raw);
        }
    }

    private static final class Catalog {
        final Map<String, Set<String>> parents = new HashMap<>();
        final Map<String, Set<String>> methods = new HashMap<>();
        final Map<String, Boolean> dataTypes = new HashMap<>();

        void add(CompilationUnitTree unit) {
            Types types = new Types(unit);
            for (Tree declaration : unit.getTypeDecls()) {
                if (!(declaration instanceof ClassTree)) continue;
                ClassTree type = (ClassTree) declaration;
                String name = types.namespace + type.getSimpleName();
                Set<String> inherited = new HashSet<>();
                type.getImplementsClause().forEach(parent -> inherited.add(types.resolve(parent.toString())));
                if (type.getExtendsClause() != null) inherited.add(types.resolve(type.getExtendsClause().toString()));
                type.getModifiers().getAnnotations().forEach(annotation -> inherited.add(types.resolve(annotation.getAnnotationType().toString())));
                parents.put(name, inherited);
                Set<String> configured = new HashSet<>();
                for (Tree item : type.getMembers()) {
                    if (item instanceof MethodTree) configured.add(((MethodTree) item).getName().toString());
                }
                methods.put(name, configured);
            }
        }

        boolean recognized(String name, Set<String> seen) {
            if (DATA_TYPES.contains(name)) return true;
            if (dataTypes.containsKey(name)) return dataTypes.get(name);
            if (!seen.add(name)) return false;
            boolean result = parents.getOrDefault(name, Set.of()).stream().anyMatch(parent -> recognized(parent, seen));
            seen.remove(name);
            dataTypes.put(name, result);
            return result;
        }
    }

    static void scan(DataLint lint, List<Path> sources, String source, SqlDataLint sql, MapperLint mapper) throws IOException {
        if (sources.isEmpty()) return;
        var compiler = ToolProvider.getSystemJavaCompiler();
        if (compiler == null) throw new IOException("JDK compiler is required");
        var diagnostic = new DiagnosticCollector<JavaFileObject>();
        try (var files = compiler.getStandardFileManager(diagnostic, null, StandardCharsets.UTF_8)) {
            var options = new ArrayList<>(List.of("-proc:none"));
            if (!source.isBlank()) options.addAll(List.of("--source", source));
            var parser = (JavacTask) compiler.getTask(null, files, diagnostic, options, null, files.getJavaFileObjectsFromPaths(sources));
            var catalog = new Catalog();
            var units = new ArrayList<CompilationUnitTree>();
            parser.parse().forEach(units::add);
            Set<String> broken = new HashSet<>();
            for (var item : diagnostic.getDiagnostics()) {
                if (item.getKind() != Diagnostic.Kind.ERROR) continue;
                if (item.getSource() == null) throw new IOException("Java source level could not be parsed");
                String file = lint.relative(Path.of(item.getSource().toUri()));
                if (broken.add(file)) lint.emit("blocked", "JAVA000", new DataLint.Site(file, item.getLineNumber(), ""),
                        "", "JDK could not parse Java input at the requested source level.");
            }
            units.removeIf(unit -> broken.contains(lint.relative(Path.of(unit.getSourceFile().toUri()))));
            units.forEach(catalog::add);
            for (CompilationUnitTree unit : units) new JavaDataLint(lint, Trees.instance(parser), unit, catalog, sql, mapper).scan(unit, null);
        }
    }

    private DataLint.Site site(Tree tree) {
        long offset = trees.getSourcePositions().getStartPosition(unit, tree);
        return new DataLint.Site(file, offset < 0 ? 1 : unit.getLineMap().getLineNumber(offset), member);
    }

    private void finding(String level, String rule, Tree tree, String shape, String message) {
        lint.emit(level, rule, site(tree), String.join("/", loops) + ":" + shape, message);
    }

    @Override
    public Void visitClass(ClassTree tree, Void unused) {
        ClassTree previous = owner;
        Map<String, String> previousFields = fields;
        Map<String, String> before = new HashMap<>(variables);
        variables.clear();
        owner = tree;
        Map<String, List<MethodTree>> previousIndex = methodIndex;
        methodIndex = RowFlow.index(tree);
        for (Tree field : tree.getMembers()) if (field instanceof VariableTree) variable((VariableTree) field);
        fields = new HashMap<>(variables);
        super.visitClass(tree, unused);
        owner = previous;
        methodIndex = previousIndex;
        fields = previousFields;
        variables.clear();
        variables.putAll(before);
        return null;
    }

    @Override
    public Void visitMethod(MethodTree tree, Void unused) {
        String previousMember = member;
        Map<String, String> before = new HashMap<>(variables);
        String className = getCurrentPath().getParentPath().getLeaf() instanceof ClassTree
                ? ((ClassTree) getCurrentPath().getParentPath().getLeaf()).getSimpleName().toString() : owner.getSimpleName().toString();
        member = className + "." + tree.getName() + "(" + tree.getParameters().stream()
                .map(parameter -> parameter.getType().toString()).collect(Collectors.joining(",")) + ")";
        boolean prior = guarded;
        boolean priorDistinct = distinct;
        boolean priorManyRead = manyRead;
        String body = tree.getBody() == null ? "" : tree.getBody().toString();
        boolean wasTransactional = transactional;
        transactional = (tree.getModifiers() + " " + owner.getModifiers()).contains("Transactional");
        if (tree.getParameters().stream().anyMatch(p -> p.getType().toString().matches(".*\\b(IPage|Page|Pageable)\\b.*")))
            mapper.pages.add(types.namespace + className + "." + tree.getName());
        if (tree.getBody() != null) {
            Map<String, Boolean> receivers = new HashMap<>();
            fields.forEach((key, value) -> addReceiver(receivers, key, value));
            tree.getParameters().forEach(p -> addReceiver(receivers, p.getName().toString(), p.getType().toString()));
            if (!receivers.isEmpty()) new RowFlow(lint, this::site, receivers, methodIndex).inspect(tree);
        }
        guarded |= GUARDED.matcher(tree.getModifiers() + " " + owner.getModifiers() + " " + body).find();
        distinct = DISTINCT.matcher(body).find();
        manyRead = MANY_READ.matcher(body).find();
        tree.getModifiers().getAnnotations().forEach(this::annotation);
        super.visitMethod(tree, unused);
        transactional = wasTransactional;
        guarded = prior;
        distinct = priorDistinct;
        manyRead = priorManyRead;
        variables.clear();
        variables.putAll(before);
        member = previousMember;
        return null;
    }

    private void annotation(AnnotationTree annotation) {
        String type = types.resolve(annotation.getAnnotationType().toString());
        if (!type.matches("org\\.apache\\.ibatis\\.annotations\\.(Select|Insert|Update|Delete)")) return;
        List<String> parts = new ArrayList<>();
        for (ExpressionTree argument : annotation.getArguments()) {
            Tree value = argument instanceof AssignmentTree ? ((AssignmentTree) argument).getExpression() : argument;
            if (argument instanceof AssignmentTree && !((AssignmentTree) argument).getVariable().toString().equals("value")) continue;
            if (!literals(value, parts)) {
                sql.gap(site(annotation), "SQL annotation uses nonliteral expressions.", List.of());
                return;
            }
        }
        String text = String.join(" ", parts);
        if (text.stripLeading().startsWith("<script"))
            sql.gap(site(annotation), "Dynamic script in SQL annotation requires inspection of generated SQL.", List.of());
        else sql.inspect(site(annotation), text, false, false, List.of());
    }

    private boolean literals(Tree value, List<String> parts) {
        if (value instanceof BinaryTree && value.getKind() == Tree.Kind.PLUS) {
            var binary = (BinaryTree) value;
            return literals(binary.getLeftOperand(), parts) && literals(binary.getRightOperand(), parts);
        }
        if (value instanceof IdentifierTree) {
            for (Tree field : owner.getMembers()) if (field instanceof VariableTree) {
                VariableTree constant = (VariableTree) field;
                if (constant.getName().contentEquals(value.toString()) && constant.getInitializer() instanceof LiteralTree)
                    return literals(constant.getInitializer(), parts);
            }
        }
        if (value instanceof LiteralTree && ((LiteralTree) value).getValue() instanceof String)
            return parts.add((String) ((LiteralTree) value).getValue());
        if (value instanceof NewArrayTree && ((NewArrayTree) value).getInitializers() != null)
            return ((NewArrayTree) value).getInitializers().stream().allMatch(item -> literals(item, parts));
        return false;
    }

    private void variable(VariableTree tree) {
        variables.put(tree.getName().toString(), tree.getType() == null ? "?" : tree.getType().toString());
    }

    @Override
    public Void visitVariable(VariableTree tree, Void unused) {
        scan(tree.getInitializer(), null);
        variable(tree);
        return null;
    }

    @Override
    public Void visitBlock(BlockTree tree, Void unused) {
        Map<String, String> before = new HashMap<>(variables);
        super.visitBlock(tree, unused);
        restore(before);
        return null;
    }

    @Override
    public Void visitLambdaExpression(LambdaExpressionTree tree, Void unused) {
        Map<String, String> before = new HashMap<>(variables);
        boolean deferred = !directCallback(tree);
        if (deferred) uncertainCallbacks++;
        super.visitLambdaExpression(tree, unused);
        if (deferred) uncertainCallbacks--;
        restore(before);
        return null;
    }

    private void restore(Map<String, String> before) {
        variables.clear();
        variables.putAll(before);
    }

    private Void loop(Tree loop, Object condition, Runnable visit) {
        loops.add(loop.getKind() + ":" + condition);
        visit.run();
        loops.remove(loops.size() - 1);
        return null;
    }

    @Override
    public Void visitForLoop(ForLoopTree tree, Void unused) {
        Map<String, String> before = new HashMap<>(variables);
        scan(tree.getInitializer(), null);
        boolean prior = guarded;
        guarded |= tree.getCondition() != null && tree.getCondition().toString().matches(".*[<>=]\\s*[0-9]+");
        loop(tree, tree.getCondition(), () -> {
            scan(tree.getCondition(), null);
            scan(tree.getStatement(), null);
            scan(tree.getUpdate(), null);
        });
        guarded = prior;
        restore(before);
        return null;
    }

    @Override
    public Void visitEnhancedForLoop(EnhancedForLoopTree tree, Void unused) {
        scan(tree.getExpression(), null);
        Map<String, String> before = new HashMap<>(variables);
        String collection = tree.getExpression().toString();
        if (collections.contains(collection) || !collections.isEmpty() && variables.containsKey(collection))
            finding("review", "MEM001", tree, collection, "Nested loop scans a collection for every outer item. Check whether a keyed lookup is appropriate.");
        variable(tree.getVariable());
        boolean prior = guarded;
        guarded |= collection.matches("(?s)(?:java\\.util\\.)?(?:List|Set)\\.of\\(.*");
        collections.add(collection);
        loop(tree, collection, () -> scan(tree.getStatement(), null));
        collections.remove(collections.size() - 1);
        guarded = prior;
        restore(before);
        return null;
    }

    @Override
    public Void visitWhileLoop(WhileLoopTree tree, Void unused) {
        return loop(tree, tree.getCondition(), () -> super.visitWhileLoop(tree, unused));
    }

    @Override
    public Void visitDoWhileLoop(DoWhileLoopTree tree, Void unused) {
        return loop(tree, tree.getCondition(), () -> super.visitDoWhileLoop(tree, unused));
    }

    private static String name(ExpressionTree select) {
        return select instanceof MemberSelectTree ? ((MemberSelectTree) select).getIdentifier().toString() : select.toString();
    }

    private String receiver(ExpressionTree select) {
        return select instanceof MemberSelectTree ? ((MemberSelectTree) select).getExpression().toString() : "";
    }

    private String declaredType(String receiver) {
        if (receiver.startsWith("this.")) return fields.getOrDefault(receiver.substring(5), receiver);
        return variables.getOrDefault(receiver, receiver);
    }

    private boolean repeated() {
        return !loops.isEmpty() || callbacks > 0;
    }

    private boolean recognized(String type) {
        return catalog.recognized(types.resolve(type), new HashSet<>());
    }

    private void addReceiver(Map<String, Boolean> receivers, String key, String type) {
        boolean known = recognized(type);
        if (known || type.matches("(?i).*(mapper|repository|dao)(?:<.*>)?")) receivers.put(key, known);
    }

    private String guard(ExpressionTree condition, boolean positive) {
        String text = condition.toString().replaceAll("[()\\s]", "");
        if (text.startsWith("!")) { positive = !positive; text = text.substring(1); }
        if (text.endsWith("==null")) positive = !positive;
        text = text.replaceFirst("[!=]=null$", "");
        if (!text.matches("[\\w$.]+")) return "";
        return (positive ? "" : "!") + text;
    }

    private String guards() {
        List<String> result = new ArrayList<>();
        var path = getCurrentPath();
        while (path.getParentPath() != null) {
            Tree child = path.getLeaf();
            path = path.getParentPath();
            Tree parent = path.getLeaf();
            if (parent instanceof CatchTree) result.add("catch");
            if (parent instanceof IfTree) {
                IfTree branch = (IfTree) parent;
                if (child != branch.getCondition()) result.add(guard(branch.getCondition(), child == branch.getThenStatement()));
            }
            if (parent instanceof ConditionalExpressionTree) {
                ConditionalExpressionTree branch = (ConditionalExpressionTree) parent;
                if (child != branch.getCondition()) result.add(guard(branch.getCondition(), child == branch.getTrueExpression()));
            }
            if (child instanceof LambdaExpressionTree && parent instanceof MethodInvocationTree) {
                ExpressionTree select = ((MethodInvocationTree) parent).getMethodSelect();
                result.add("callback:" + types.resolve(declaredType(receiver(select))) + "." + name(select));
            }
        }
        return String.join(" ", result);
    }

    private boolean collectionInput(String args) {
        for (String argument : args.split(",\\s*")) {
            if (isCollection(argument.strip())) return true;
        }
        var bound = COLLECTION_BOUND.matcher(args);
        while (bound.find()) {
            if (isCollection(bound.group(1))) return true;
        }
        return args.matches("(?s).*\\b(?:(?:List|Set)\\.of|subList|partition)\\s*\\(.*");
    }

    private boolean isCollection(String receiver) {
        String type = declaredType(receiver);
        return !type.equals(receiver) && COLLECTION_TYPE.matcher(type).matches();
    }

    private void call(Tree tree, String receiver, String operation, String args, boolean viaHelper) {
        String declared = declaredType(receiver);
        String type = types.resolve(declared);
        boolean known = recognized(declared);
        boolean plausible = known || declared.matches("(?i).*(mapper|repository|dao|jdbctemplate)(?:<.*>)?");
        if (!viaHelper && !receiver.isEmpty()) {
            lint.emit("internal", "CALL", site(tree), tree.toString(), type + "." + operation, List.of(), guards());
        }
        if (plausible && operation.matches("saveBatch|saveAll|insertBatch|batchUpdate|deleteBatchIds|deleteByIds")) {
            if (transactional && repeated()) finding("review", "WRITE008", tree, operation, "Check lock lifetime across batches in this transaction.");
            if (getCurrentPath().getParentPath().getLeaf() instanceof ExpressionStatementTree)
                finding("review", "WRITE009", tree, operation, "Verify affected rows, failures and version protection for this batch.");
        }
        if (plausible && operation.matches("update|delete") && args.matches("(?s).*\\b(?:Wrapper|Wrappers|QueryWrapper|UpdateWrapper)\\b.*"))
            finding("review", "WRITE003", tree, operation, "Check empty or optional wrapper predicates.");
        if (known || plausible && catalog.methods.containsKey(type)) mapper.call(type, operation, site(tree));
        if (BATCH.contains(operation) || operation.matches("(?i).*(?:batch|bulk|allById).*")) return;
        String rule = OPERATIONS.get(operation);
        String shape = receiver + "." + operation + args;
        if (rule != null && plausible) {
            boolean single = !collectionInput(args);
            if (repeated() && single) {
                String code = viaHelper ? "DB006" : callbacks > 0 ? "DB005" : rule;
                finding(known && !guarded && uncertainCallbacks == 0 ? "error" : "review", code, tree, shape,
                        "Data access may run once per item. Check the execution count, batch options and transaction semantics.");
                if (catalog.methods.getOrDefault(type, Set.of()).stream().anyMatch(BATCH::contains))
                    finding("review", "DB010", tree, shape, "This type declares a batch method. Compare scope and write semantics.");
            }
            if (rule.equals("DB001") && reads.merge(member + ":" + shape, 1, Integer::sum) > 1)
                finding("review", "DB007", tree, shape, "This call and its arguments also occur in a different location. Check reuse and branches.");
            if (repeated() && rule.equals("DB001") && distinct)
                finding("review", "DB008", tree, shape, "A deduplication step is also present. Check whether keys can be deduplicated before lookup.");
        } else if (repeated() && plausible && operation.matches("(?i)^(select|query|find|load|insert|save|update|delete|remove|count|exists).+")) {
            finding("review", callbacks > 0 ? "DB005" : "DB006", tree, shape, "Custom access method could run once per item. Verify the call chain.");
        }
    }

    private Void argumentScan(MethodInvocationTree tree, String operation) {
        scan(tree.getMethodSelect(), null);
        for (ExpressionTree argument : tree.getArguments()) {
            boolean callback = (TERMINAL.contains(operation) || PIPELINE.contains(operation))
                    && (argument instanceof LambdaExpressionTree || argument instanceof MemberReferenceTree);
            boolean uncertain = callback && (!TERMINAL.contains(operation) || !collectionCallback(tree.getMethodSelect()));
            if (callback) callbacks++;
            if (uncertain) uncertainCallbacks++;
            scan(argument, null);
            if (uncertain) uncertainCallbacks--;
            if (callback) callbacks--;
        }
        return null;
    }

    private boolean collectionCallback(ExpressionTree select) {
        String receiver = receiver(select);
        return isCollection(receiver)
                || receiver.matches("(?s).*(?:\\.stream\\(|\\.parallelStream\\(|\\b(?:Stream|List|Set)\\.of\\().*");
    }

    private boolean directCallback(Tree tree) {
        Tree parent = getCurrentPath().getParentPath().getLeaf();
        if (!(parent instanceof MethodInvocationTree)) return false;
        MethodInvocationTree call = (MethodInvocationTree) parent;
        return call.getArguments().contains(tree) && TERMINAL.contains(name(call.getMethodSelect()))
                && collectionCallback(call.getMethodSelect());
    }

    @Override
    public Void visitMethodInvocation(MethodInvocationTree tree, Void unused) {
        String operation = name(tree.getMethodSelect());
        String receiver = receiver(tree.getMethodSelect());
        String args = tree.getArguments().toString();
        call(tree, receiver, operation, args, false);
        if (repeated() && (receiver.isEmpty() || receiver.equals("this"))) helper(tree, operation);
        if (repeated() && MATCH.contains(operation) && isCollection(receiver) && LIST_TYPE.matcher(declaredType(receiver)).matches())
            finding("review", operation.equals("contains") ? "MEM003" : "MEM004", tree, tree.toString(),
                    "Repeated linear lookup on a list. Check whether a keyed lookup preserves order and duplicates.");
        if (repeated() && operation.equals("stream") && callbacks > 0)
            finding("review", "MEM002", tree, tree.toString(), "Nested stream may scan the same collection for each item.");
        if (operation.equals("subList") && manyRead)
            finding("review", "DB009", tree, tree.toString(), "In-memory slicing follows a possible collection query. Check the source bound.");
        return argumentScan(tree, operation);
    }

    private void helper(MethodInvocationTree tree, String operation) {
        if (owner == null) return;
        MethodTree target = null;
        for (MethodTree candidate : methodIndex.getOrDefault(operation, List.of())) {
            if (candidate.getParameters().size() != tree.getArguments().size()) continue;
            if (target != null) return;
            target = candidate;
        }
        if (target == null || target.getBody() == null || target.getBody().getStatements().size() != 1
                || !target.getModifiers().getFlags().contains(javax.lang.model.element.Modifier.PRIVATE)) return;
        Tree statement = target.getBody().getStatements().get(0);
        ExpressionTree expression = statement instanceof ReturnTree ? ((ReturnTree) statement).getExpression()
                : statement instanceof ExpressionStatementTree ? ((ExpressionStatementTree) statement).getExpression() : null;
        if (expression instanceof MethodInvocationTree) {
            MethodInvocationTree invocation = (MethodInvocationTree) expression;
            String receiver = receiver(invocation.getMethodSelect());
            String fieldName = receiver.startsWith("this.") ? receiver.substring(5) : receiver;
            boolean field = fields.containsKey(fieldName) && fields.get(fieldName).equals(declaredType(receiver))
                    && target.getParameters().stream().noneMatch(parameter -> parameter.getName().contentEquals(receiver));
            if (field && target.getModifiers().getAnnotations().isEmpty())
                call(tree, receiver, name(invocation.getMethodSelect()), tree.getArguments() + "->" + invocation.getArguments(), true);
        }
    }

    @Override
    public Void visitMemberReference(MemberReferenceTree tree, Void unused) {
        boolean deferred = !directCallback(tree);
        if (deferred) uncertainCallbacks++;
        if (repeated()) call(tree, tree.getQualifierExpression().toString(), tree.getName().toString(), "::", false);
        if (deferred) uncertainCallbacks--;
        return super.visitMemberReference(tree, unused);
    }
}
