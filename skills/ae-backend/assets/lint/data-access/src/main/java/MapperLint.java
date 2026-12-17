import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;

final class MapperLint {
    private static final Set<String> STATEMENTS = Set.of("select", "insert", "update", "delete");
    private static final Set<String> WRITES = Set.of("insert", "update", "delete");
    private static final Set<String> NESTED = Set.of("association", "collection", "case");
    private final Map<String, Element> fragments = new HashMap<>();
    private final Map<String, List<DataLint.Site>> callers = new HashMap<>();
    private final Set<String> ambiguous = new HashSet<>();
    private final List<Element> statements = new ArrayList<>();
    private final DataLint lint;
    final SqlDataLint sql;
    final Set<String> pages = new HashSet<>();
    private final int limit = Integer.getInteger("samples", 32);

    MapperLint(DataLint lint) {
        this.lint = lint;
        sql = new SqlDataLint(lint);
    }

    private static final class Element {
        final String name;
        final String file;
        final String namespace;
        final long line;
        final Map<String, String> attributes = new HashMap<>();
        final List<Object> parts = new ArrayList<>();

        Element(String name, String file, String namespace, long line) {
            this.name = name;
            this.file = file;
            this.namespace = namespace;
            this.line = line;
        }

        String value(String key) {
            return attributes.getOrDefault(key, "");
        }

        String identifier() {
            return namespace + "." + value("id");
        }
    }

    private static XMLInputFactory factory() {
        XMLInputFactory factory = XMLInputFactory.newFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        factory.setXMLResolver((pub, sys, base, ns) -> { throw new XMLStreamException("External resource"); });
        return factory;
    }

    void read(Path file) {
        String relative = lint.relative(file);
        DataLint.Site site = new DataLint.Site(relative, 1, "Mapper XML");
        try (InputStream input = Files.newInputStream(file)) {
            var reader = factory().createXMLStreamReader(input);
            try {
                readElements(relative, reader);
            } finally {
                reader.close();
            }
        } catch (Exception failure) {
            lint.emit("blocked", "XML000", site, "", "XML input could not be read safely.", List.of());
        }
    }

    private void readElements(String file, javax.xml.stream.XMLStreamReader reader) throws XMLStreamException {
        var stack = new ArrayDeque<Element>();
        String namespace = "";
        while (reader.hasNext()) {
            int event = reader.next();
            if (event == XMLStreamConstants.START_ELEMENT) {
                String name = reader.getLocalName();
                if (stack.isEmpty()) {
                    if (!name.equals("mapper")) return;
                    namespace = reader.getAttributeValue(null, "namespace");
                    if (namespace == null || namespace.isBlank()) throw new XMLStreamException("Missing mapper namespace");
                }
                Element element = new Element(name, file, namespace, reader.getLocation().getLineNumber());
                for (int index = 0; index < reader.getAttributeCount(); index++)
                    element.attributes.put(reader.getAttributeLocalName(index), reader.getAttributeValue(index));
                if (!stack.isEmpty()) stack.peek().parts.add(element);
                if (stack.size() >= 64) throw new XMLStreamException("XML depth limit");
                stack.push(element);
            } else if (event == XMLStreamConstants.END_ELEMENT) {
                Element complete = stack.pop();
                if (stack.size() == 1) register(complete);
            } else if ((event == XMLStreamConstants.CHARACTERS || event == XMLStreamConstants.CDATA) && !stack.isEmpty()) {
                stack.peek().parts.add(reader.getText());
            } else if (event == XMLStreamConstants.ENTITY_REFERENCE) {
                throw new XMLStreamException("Entity reference");
            }
        }
    }

    private void register(Element element) {
        if (element.name.equals("sql") && fragments.putIfAbsent(element.identifier(), element) != null)
            ambiguous.add(element.identifier());
        if (STATEMENTS.contains(element.name)) statements.add(element);
        if (element.name.equals("resultMap")) nested(element, element.identifier());
    }

    private void nested(Element element, String owner) {
        if (NESTED.contains(element.name) && !element.value("select").isEmpty())
            lint.emit("review", "SQL011", new DataLint.Site(element.file, element.line, owner), element.value("select"),
                    "Nested result mapping may run a query per row. Check fetching and result cardinality.");
        for (Object part : element.parts) if (part instanceof Element) nested((Element) part, owner);
    }

    void call(String type, String method, DataLint.Site site) {
        callers.computeIfAbsent(type + "." + method, ignored -> new ArrayList<>()).add(site);
    }

    private final class Expansion {
        final Set<String> dependencies = new LinkedHashSet<>();
        final Set<Element> path = new HashSet<>();
        final Map<Element, String> multipleWrites = new java.util.LinkedHashMap<>();
        final Map<String, String> bindings = new HashMap<>();
        final Set<String> branches = new LinkedHashSet<>();
        final Set<String> included = new LinkedHashSet<>();
        String focus;
        boolean dynamic;
        boolean uncovered;
        int visited;

        String render(Element element, boolean minimal, boolean write) {
            if (++visited > 4096 || path.size() >= 32 || !path.add(element)) {
                uncovered = true;
                return "";
            }
            dependencies.add(element.file);
            String text = expand(element, minimal, write);
            path.remove(element);
            return text;
        }

        String expand(Element element, boolean minimal, boolean write) {
            switch (element.name) {
                case "include":
                    String reference = element.value("refid");
                    String key = reference.contains(".") ? reference : element.namespace + "." + reference;
                    included.add(key);
                    Element fragment = fragments.get(key);
                    if (fragment != null && !ambiguous.contains(key) && element.parts.stream().noneMatch(Element.class::isInstance))
                        return include(fragment, minimal, write);
                    uncovered = true;
                    return "";
                case "foreach":
                    dynamic = true;
                    if (write && element.value("separator").strip().equals(";")) {
                        String content = body(element, false, false).strip();
                        if (content.matches("(?is)^(insert|update|delete)\\s+.+"))
                            multipleWrites.putIfAbsent(element, DataLint.digest(content.replaceAll("\\s+", " ")));
                    }
                    return minimal ? "" : element.value("open") + body(element, false, write) + element.value("close");
                case "bind":
                    String literal = element.value("value").strip();
                    if (literal.matches("true|false|null") && !bindings.containsKey(element.value("name")))
                        bindings.put(element.value("name"), literal);
                    else { bindings.remove(element.value("name")); uncovered = true; }
                    return "";
                case "if":
                case "when":
                    dynamic = true;
                    return enabled(element, minimal) ? body(element, false, write) : "";
                case "choose":
                    dynamic = true;
                    return choice(element, minimal, write);
                case "where":
                    String where = body(element, minimal, write).strip().replaceFirst("(?i)^(?:AND|OR)\\s+", "");
                    return trim(where, "WHERE", "", "", "");
                case "set":
                    return trim(body(element, minimal, write), "SET", "", "", ",");
                case "trim":
                    return trim(body(element, minimal, write), element.value("prefix"), element.value("suffix"),
                            element.value("prefixOverrides"), element.value("suffixOverrides"));
                default:
                    if (!STATEMENTS.contains(element.name) && !Set.of("otherwise", "sql").contains(element.name))
                        uncovered = true;
                    return body(element, minimal, write);
            }
        }

        String body(Element element, boolean minimal, boolean write) {
            StringBuilder text = new StringBuilder();
            for (Object part : element.parts) {
                text.append(part instanceof Element ? render((Element) part, minimal, write) : part);
                if (text.length() > 512_000) {
                    uncovered = true;
                    return "";
                }
            }
            return text.toString();
        }

        String include(Element fragment, boolean minimal, boolean write) {
            String text = render(fragment, minimal, write);
            if (text.matches("(?is).*\\b(?:join|select|group by|regexp|rlike|over)\\b.*")) {
                var site = new DataLint.Site(fragment.file, fragment.line, fragment.identifier());
                lint.emit("internal", "FRAGMENT", site, "", "", List.of());
            }
            return text;
        }

        boolean enabled(Element element, boolean minimal) {
            String test = element.value("test").replaceAll("\\s+", "");
            boolean inverse = test.startsWith("!") || test.endsWith("==false") || test.endsWith("!=null");
            String key = test.replaceFirst("^!", "").replaceFirst("(?:==false|==true|[!=]=null)$", "");
            String value = bindings.getOrDefault(key, key);
            if (value.matches("true|false|null")) return inverse != (test.endsWith("null") ? value.equals("null") : value.equals("true"));
            String id = (test.endsWith("null") ? "null:" : "bool:") + key;
            branches.add(id);
            return inverse != (focus == null ? !minimal : focus.equals(id));
        }

        String choice(Element element, boolean minimal, boolean write) {
            Element fallback = null;
            Element selected = null;
            for (Object part : element.parts) if (part instanceof Element) {
                Element child = (Element)part;
                if (child.name.equals("otherwise")) fallback = child;
                if (child.name.equals("when") && enabled(child, minimal) && selected == null) selected = child;
            }
            if (selected == null) selected = fallback;
            return selected == null ? "" : body(selected, minimal, write);
        }
    }

    private static String trim(String body, String prefix, String suffix, String prefixes, String suffixes) {
        String text = body.strip();
        for (String item : prefixes.split("\\|")) {
            if (!item.isBlank() && text.regionMatches(true, 0, item, 0, item.length())) {
                text = text.substring(item.length()).stripLeading();
                break;
            }
        }
        for (String item : suffixes.split("\\|")) {
            if (!item.isBlank() && text.regionMatches(true, text.length() - item.length(), item, 0, item.length())) {
                text = text.substring(0, text.length() - item.length()).stripTrailing();
                break;
            }
        }
        return text.isEmpty() ? "" : " " + prefix + " " + text + " " + suffix + " ";
    }

    void inspect() {
        for (Element element : statements) inspect(element);
    }

    private void inspect(Element element) {
        var site = new DataLint.Site(element.file, element.line, element.identifier());
        var expansion = new Expansion();
        Set<String> samples = new LinkedHashSet<>();
        List<String> cases = new ArrayList<>();
        cases.add(null);
        cases.add(null);
        for (int i = 0; i < cases.size() && i < limit; i++) {
            expansion.bindings.clear();
            expansion.focus = cases.get(i);
            expansion.visited = 0;
            String text = expansion.render(element, i == 1, WRITES.contains(element.name));
            samples.add(text.strip().replaceAll("[ \t]+", " "));
            for (String branch : expansion.branches) if (!cases.contains(branch)) cases.add(branch);
            if (expansion.branches.isEmpty() && !expansion.dynamic) break;
        }
        List<DataLint.Site> related = callers.getOrDefault(element.identifier(), List.of());
        related.forEach(call -> expansion.dependencies.add(call.file));
        List<String> deps = List.copyOf(expansion.dependencies);
        if (expansion.uncovered || cases.size() > limit && expansion.dynamic)
            sql.gap(site, "Some branches or includes could not be expanded. Check the final SQL.", deps);
        lint.emit("internal", "MAPPER", site, "", String.join("\0", expansion.included), deps,
                (pages.contains(site.member) ? "page" : "") + "|" + String.join(",", expansion.branches));
        expansion.multipleWrites.forEach((loop, shape) ->
                lint.emit("error", "WRITE004", new DataLint.Site(loop.file, loop.line, site.member),
                        site.file + ":" + shape, "MyBatis foreach emits independent writes separated by semicolons.", deps));
        String typical = samples.iterator().next();
        for (String sample : samples) sql.inspect(site, sample, expansion.dynamic || expansion.uncovered,
                SqlDataLint.predicateChanges(typical, sample), deps);
    }
}
