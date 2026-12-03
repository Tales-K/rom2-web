// Aplica nomes de funcoes conhecidas (tools/re/known_functions.json) ao programa.
// Args: <known_functions.json> [relatorio.tsv]
// @category A2RE
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.Address;
import ghidra.program.model.listing.Function;
import ghidra.program.model.symbol.SourceType;
import com.google.gson.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;

public class A2ApplyKnownNames extends GhidraScript {
    @Override
    protected void run() throws Exception {
        String[] args = getScriptArgs();
        if (args.length < 1) throw new IllegalArgumentException("uso: A2ApplyKnownNames <known_functions.json> [relatorio.tsv]");
        String json = new String(Files.readAllBytes(Paths.get(args[0])), StandardCharsets.UTF_8);
        JsonArray arr = JsonParser.parseString(json).getAsJsonObject().getAsJsonArray("functions");
        StringBuilder rep = new StringBuilder("va\tnome\tresultado\n");
        int ok = 0, created = 0, mid = 0, fail = 0;
        for (JsonElement el : arr) {
            JsonObject o = el.getAsJsonObject();
            long va = Long.decode(o.get("va").getAsString());
            String name = o.get("name").getAsString();
            String desc = o.get("desc").getAsString();
            Address a = toAddr(va);
            String res;
            try {
                Function f = getFunctionAt(a);
                boolean made = false;
                if (f == null) {
                    Function c = getFunctionContaining(a);
                    if (c != null) {
                        createLabel(a, name, true, SourceType.USER_DEFINED);
                        setEOLComment(a, name + ": " + desc);
                        res = "MID(dentro de " + c.getName() + "@" + c.getEntryPoint() + ")";
                        mid++;
                        rep.append(String.format("0x%06x\t%s\t%s%n", va, name, res));
                        continue;
                    }
                    disassemble(a);
                    f = createFunction(a, name);
                    made = true;
                }
                if (f == null) {
                    res = "FALHA(sem funcao)";
                    fail++;
                } else {
                    f.setName(name, SourceType.USER_DEFINED);
                    f.setComment(desc);
                    if (made) { created++; res = "CRIADA"; } else { ok++; res = "OK"; }
                }
            } catch (Exception e) {
                res = "FALHA(" + e.getMessage() + ")";
                fail++;
            }
            rep.append(String.format("0x%06x\t%s\t%s%n", va, name, res));
        }
        println(String.format("A2ApplyKnownNames: total=%d renomeadas=%d criadas=%d meio-de-funcao=%d falhas=%d",
            arr.size(), ok, created, mid, fail));
        if (args.length > 1) {
            Files.write(Paths.get(args[1]), rep.toString().getBytes(StandardCharsets.UTF_8));
        }
    }
}
