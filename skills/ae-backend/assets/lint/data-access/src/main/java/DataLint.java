import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;
import java.util.stream.Stream;

final class DataLint {
    private final List<String> results = new ArrayList<>();
    private final Path root;
    private final List<String> sqlSamples = new ArrayList<>();
    private final boolean compareSql = Boolean.getBoolean("compareSql");
    private int sampleBytes;
    private int omittedSqlSamples;

    private DataLint(Path root) {
        this.root = root;
    }

    static final class Site {
        final String file;
        final long line;
        final String member;

        Site(String file, long line, String member) {
            this.file = file;
            this.line = Math.max(1, line);
            this.member = member;
        }
    }

    static String digest(String value) {
        try {
            byte[] bytes = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        } catch (NoSuchAlgorithmException failure) {
            throw new IllegalStateException(failure);
        }
    }

    void emit(String level, String rule, Site site, String shape, String message, List<String> dependencies) {
        emit(level, rule, site, shape, message, dependencies, "");
    }

    void emit(String level, String rule, Site site, String shape, String message, List<String> dependencies, String extra) {
        String identity = digest(String.join("\n", rule, site.file, site.member, shape));
        results.add(Stream.of(level, rule, site.file, Long.toString(site.line), site.member, identity, message,
                String.join("\0", dependencies), extra).map(DataLint::encode).collect(Collectors.joining("\t")));
    }

    void emit(String level, String rule, Site site, String shape, String message) {
        emit(level, rule, site, shape, message, List.of());
    }

    void sqlSample(Site site, String input, List<String> facts, List<Integer> lines, long nanos, boolean dynamic, boolean optionalVariant) {
        if (!compareSql) return;
        if (sqlSamples.size() >= 2000 || sampleBytes + input.length() > 4_000_000) {
            omittedSqlSamples++;
            return;
        }
        sampleBytes += input.length();
        sqlSamples.add(Stream.of(site.file, Long.toString(site.line), input, String.join(";", facts),
                Long.toString(nanos), Boolean.toString(dynamic), Boolean.toString(optionalVariant),
                lines.stream().map(String::valueOf).collect(Collectors.joining(",")))
                .map(DataLint::encode).collect(Collectors.joining("\t")));
    }

    String relative(Path file) {
        return root.relativize(file).toString().replace('\\', '/');
    }

    private static String encode(String field) {
        return Base64.getEncoder().encodeToString(field.getBytes(StandardCharsets.UTF_8));
    }

    private void scan(String source) throws IOException {
        List<Path> files;
        try (Stream<Path> paths = Files.walk(root)) {
            files = paths.filter(Files::isRegularFile).sorted().collect(Collectors.toList());
        }
        MapperLint mapper = new MapperLint(this);
        for (Path file : files) {
            String name = relative(file).toLowerCase(Locale.ROOT);
            if (name.endsWith(".xml")) mapper.read(file);
            if (name.endsWith(".sql")) mapper.sql.file(file);
        }
        JavaDataLint.scan(this, files.stream().filter(file -> relative(file).endsWith(".java"))
                .collect(Collectors.toList()), source, mapper.sql, mapper);
        mapper.inspect();
    }

    public static void main(String[] args) throws IOException {
        if (!Files.exists(Path.of("source-version"))) {
            try {
                var parser = net.sf.jsqlparser.parser.CCJSqlParserUtil.class;
                Files.writeString(Path.of("parser-path"), Path.of(parser.getProtectionDomain().getCodeSource().getLocation().toURI()).toString());
                return;
            } catch (java.net.URISyntaxException invalid) {
                throw new IOException(invalid);
            }
        }
        String source = Files.readString(Path.of("source-version")).strip();
        for (String name : List.of("current", "previous")) {
            Path root = Path.of(name).toAbsolutePath();
            if (!Files.isDirectory(root)) continue;
            DataLint lint = new DataLint(root);
            lint.scan(source);
            Files.write(Path.of(name + ".findings"), lint.results, StandardCharsets.UTF_8);
            if (lint.compareSql) {
                lint.sqlSamples.add(0, Integer.toString(lint.omittedSqlSamples));
                Files.write(Path.of(name + ".sql-samples"), lint.sqlSamples, StandardCharsets.UTF_8);
            }
        }
    }
}
