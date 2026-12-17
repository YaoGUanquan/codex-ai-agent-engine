import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.ArrayList;
import java.util.regex.Pattern;
import net.sf.jsqlparser.JSQLParserException;
import net.sf.jsqlparser.expression.Expression;
import net.sf.jsqlparser.expression.LongValue;
import net.sf.jsqlparser.expression.operators.relational.EqualsTo;
import net.sf.jsqlparser.parser.CCJSqlParserUtil;
import net.sf.jsqlparser.parser.Token;
import net.sf.jsqlparser.schema.Table;
import net.sf.jsqlparser.statement.Statement;
import net.sf.jsqlparser.statement.delete.Delete;
import net.sf.jsqlparser.statement.select.PlainSelect;
import net.sf.jsqlparser.statement.update.Update;

final class SqlDataLint {
    private static final Pattern TEXT = Pattern.compile(
            "'(?:''|\\\\.|[^'])*'|\"(?:\"\"|[^\"])*\"|`(?:``|[^`])*`|/\\*[\\s\\S]*?\\*/|--[^\\r\\n]*");
    private static final Pattern MIGRATION = Pattern.compile("(?i)(?:^|/)(?:migrations?|flyway|liquibase|backfill)(?:/|$)");
    private static final Pattern WHERE = Pattern.compile("(?i)\\bwhere\\b");
    private static final Map<String, String> REVIEW = Map.ofEntries(
            Map.entry("SQL001", "No visible bound on the rows read. Check the access path and expected result size."),
            Map.entry("SQL005", "Offset may be deep or ordering is absent. Check stable ordering and representative pages."),
            Map.entry("SQL007", "Join may expand the result. Check key uniqueness and the number of intermediate rows."),
            Map.entry("SQL012", "Optional predicates can disappear. Check empty inputs and the final query scope."),
            Map.entry("WRITE003", "Writes may lose their predicate. Check dynamic inputs and the resulting statement."),
            Map.entry("WRITE005", "Batch size depends on the caller. Check row, bind parameter, byte and transaction limits."),
            Map.entry("WRITE010", "Check the lock range, acquisition order and duration."),
            Map.entry("DDL006", "Check index or table change cost, locking, and recovery on the target engine."),
            Map.entry("DDL007", "Check backfill or destructive migration scope, batching, preflight and recovery."));
    private final DataLint lint;

    SqlDataLint(DataLint lint) {
        this.lint = lint;
    }

    void file(Path file) throws IOException {
        inspect(new DataLint.Site(lint.relative(file), 1, "SQL script"), Files.readString(file),
                false, false, List.of());
    }

    private static boolean empty(Collection<?> values) {
        return values == null || values.isEmpty();
    }

    private static boolean unbounded(Expression where) {
        if (where == null) return true;
        if (!(where instanceof EqualsTo)) return false;
        EqualsTo equals = (EqualsTo) where;
        return equals.getLeftExpression() instanceof LongValue && equals.getRightExpression() instanceof LongValue
                && ((LongValue) equals.getLeftExpression()).getValue() == ((LongValue) equals.getRightExpression()).getValue();
    }

    private static boolean single(Update update) {
        return update.getFromItem() == null && empty(update.getJoins()) && empty(update.getStartJoins())
                && empty(update.getWithItemsList());
    }

    private static boolean single(Delete delete) {
        return empty(delete.getJoins()) && empty(delete.getUsingList()) && empty(delete.getWithItemsList())
                && (empty(delete.getTables()) || delete.getTables().size() == 1 && delete.getTable().equals(delete.getTables().get(0)));
    }

    void gap(DataLint.Site site, String message, List<String> dependencies) {
        lint.emit("gap", "SQL000", site, message, message, dependencies);
    }

    void inspect(DataLint.Site site, String raw, boolean dynamic, boolean optionalVariant, List<String> dependencies) {
        if (raw.isBlank()) return;
        if (raw.length() > 512_000) {
            gap(site, "SQL template is too large or contains runtime substitution.", dependencies);
            return;
        }
        String input = raw.replaceAll("#\\{[^{}]*}", "?");
        if (raw.contains("${")) {
            gap(site, "Runtime interpolation prevents complete SQL analysis.", dependencies);
            input = input.replaceAll("\\$\\{[^{}]*}", "?");
            dynamic = true;
        }
        long start = System.nanoTime();
        try {
            var statements = CCJSqlParserUtil.parseStatements(input, parser -> parser.withTimeOut(1500));
            long elapsed = System.nanoTime() - start;
            List<Integer> lines = site.member.equals("SQL script") ? statementLines(input) : List.of();
            if (Boolean.getBoolean("compareSql")) lint.sqlSample(site, input,
                    statements.stream().map(SqlDataLint::structure).collect(java.util.stream.Collectors.toList()),
                    lines.size() == statements.size() ? lines : List.of(), elapsed, dynamic, optionalVariant);
            Map<String, Integer> occurrences = new HashMap<>();
            int index = 0;
            for (Statement statement : statements) {
                String shape = DataLint.digest(statement.toString());
                int occurrence = occurrences.merge(shape, 1, Integer::sum);
                DataLint.Site located = lines.size() == statements.size()
                        ? new DataLint.Site(site.file, lines.get(index), site.member) : site;
                lint.emit("internal", "TEMPLATE", located, shape, statement.toString(), dependencies);
                inspectStatement(located, statement, shape + ":" + occurrence, dynamic, optionalVariant, dependencies);
                index++;
            }
        } catch (JSQLParserException | RuntimeException failure) {
            lint.sqlSample(site, input, List.of("failed"), List.of(), System.nanoTime() - start, dynamic, optionalVariant);
            lint.emit("internal", "TEMPLATE", site, input, input, dependencies);
            gap(site, "SQL syntax or dialect could not be analyzed. Verify the generated statement separately.", dependencies);
        }
    }

    private static String structure(Statement statement) {
        if (statement instanceof PlainSelect) {
            PlainSelect select = (PlainSelect) statement;
            return "select:" + (select.getWhere() != null ? "where" : "none") + ":"
                    + (select.getLimit() != null || select.getFetch() != null || select.getTop() != null || select.getFirst() != null)
                    + ":" + (select.getOffset() != null || select.getLimit() != null && select.getLimit().getOffset() != null)
                    + ":" + (empty(select.getJoins()) ? 0 : select.getJoins().size())
                    + ":" + (empty(select.getWithItemsList()) ? 0 : select.getWithItemsList().size())
                    + ":" + (select.getGroupBy() != null) + ":" + (select.getDistinct() != null)
                    + ":" + (select.getForMode() != null);
        }
        if (statement instanceof Update) {
            Update update = (Update) statement;
            return "update:" + unbounded(update.getWhere()) + ":" + (update.getLimit() != null) + ":" + single(update);
        }
        if (statement instanceof Delete) {
            Delete delete = (Delete) statement;
            return "delete:" + unbounded(delete.getWhere()) + ":" + (delete.getLimit() != null) + ":" + single(delete);
        }
        String sql = statement.toString().stripLeading().toLowerCase(Locale.ROOT);
        if (sql.startsWith("insert ")) return "insert";
        if (sql.startsWith("alter table ")) return "alter-table";
        if (sql.startsWith("create index ") || sql.startsWith("create unique index ")) return "create-index";
        if (sql.startsWith("drop index ")) return "drop-index";
        if (sql.startsWith("drop table ")) return "drop-table";
        if (sql.startsWith("truncate ")) return "truncate";
        if (sql.startsWith("select ") || sql.startsWith("with ") || sql.startsWith("(")) return "set-query";
        return "other";
    }

    static boolean predicateChanges(String typical, String minimal) {
        return !filterPart(typical).equals(filterPart(minimal));
    }

    private static String filterPart(String sql) {
        String tokens = TEXT.matcher(sql).replaceAll("''");
        var match = WHERE.matcher(tokens);
        return match.find() ? tokens.substring(match.end()).strip().replaceAll("\\s+", " ") : "";
    }

    private static List<Integer> statementLines(String sql) {
        var parser = CCJSqlParserUtil.newParser(sql);
        List<Integer> lines = new ArrayList<>();
        boolean start = true;
        for (Token token = parser.getNextToken(); token.kind != 0; token = parser.getNextToken()) {
            if (token.image.equals(";")) {
                start = true;
            } else if (start) {
                lines.add(token.beginLine);
                start = false;
            }
        }
        return lines;
    }

    private void inspectStatement(DataLint.Site site, Statement statement, String shape, boolean dynamic,
                                  boolean optionalVariant, List<String> dependencies) {
        String tokens = TEXT.matcher(statement.toString()).replaceAll("''").toLowerCase(Locale.ROOT);
        if (statement instanceof PlainSelect) checkSelect(site, (PlainSelect) statement, shape, optionalVariant, dependencies);
        if (statement instanceof Update) {
            Update update = (Update) statement;
            if (single(update) && unbounded(update.getWhere()) && update.getLimit() == null)
                write(site, "WRITE001", shape, dynamic, dependencies);
            else if (optionalVariant) review(site, "WRITE003", shape, dependencies);
            else if (MIGRATION.matcher(site.file).find()) review(site, "DDL007", shape, dependencies);
        }
        if (statement instanceof Delete) {
            Delete delete = (Delete) statement;
            if (single(delete) && unbounded(delete.getWhere()) && delete.getLimit() == null)
                write(site, "WRITE002", shape, dynamic, dependencies);
            else if (optionalVariant) review(site, "WRITE003", shape, dependencies);
            else if (MIGRATION.matcher(site.file).find()) review(site, "DDL007", shape, dependencies);
        }
        if (tokens.matches("(?s)^insert\\b.*\\),\\s*\\(.*")) review(site, "WRITE005", shape, dependencies);
        if (tokens.matches("(?s).*\\bfor\\s+(?:no\\s+key\\s+)?update\\b.*")) review(site, "WRITE010", shape, dependencies);
        if (tokens.matches("(?s)^(?:alter\\s+table|(?:create(?:\\s+unique)?|drop)\\s+index)\\b.*"))
            review(site, "DDL006", shape, dependencies);
        if (tokens.matches("(?s)^(?:truncate|drop\\s+table)\\b.*")) review(site, "DDL007", shape, dependencies);
    }

    private void checkSelect(DataLint.Site site, PlainSelect query, String shape, boolean optionalVariant, List<String> deps) {
        boolean limited = query.getLimit() != null || query.getFetch() != null || query.getTop() != null || query.getFirst() != null;
        if (query.getFromItem() instanceof Table && unbounded(query.getWhere())) {
            if (!limited) review(site, "SQL001", shape, deps);
        }
        if (optionalVariant) review(site, "SQL012", shape, deps);
        Expression offset = query.getOffset() != null ? query.getOffset().getOffset()
                : query.getLimit() == null ? null : query.getLimit().getOffset();
        if (offset != null) {
            boolean deep = !(offset instanceof LongValue) || ((LongValue) offset).getValue() >= Integer.getInteger("offset", 10000);
            lint.emit("review", "SQL005", site, shape, deep ? REVIEW.get("SQL005") : "Verify stable ordering across offset pages.", deps, deep ? "deep" : "bounded");
        }
        if (!empty(query.getJoins())) review(site, "SQL007", shape, deps);
    }

    private void write(DataLint.Site site, String rule, String shape, boolean dynamic, List<String> deps) {
        if (dynamic) {
            review(site, "WRITE003", shape, deps);
        } else if (MIGRATION.matcher(site.file).find()) {
            review(site, "DDL007", shape, deps);
        } else {
            lint.emit("error", rule, site, shape, "Single-table write has no effective predicate or row limit.", deps);
        }
    }

    private void review(DataLint.Site site, String rule, String shape, List<String> deps) {
        lint.emit("review", rule, site, shape, REVIEW.get(rule), deps);
    }
}
