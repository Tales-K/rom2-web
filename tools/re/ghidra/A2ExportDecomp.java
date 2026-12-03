// Exporta o codigo decompilado de todas as funcoes como C (um arquivo por faixa de 64 KB),
// mais index.tsv, callgraph.tsv e strings.tsv.
// Args: <pasta_saida> [lo_hex=0x401000] [hi_hex=0x57d000]
// @category A2RE
import ghidra.app.script.GhidraScript;
import ghidra.app.decompiler.*;
import ghidra.program.model.listing.*;
import ghidra.program.model.symbol.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

public class A2ExportDecomp extends GhidraScript {
    private PrintWriter cur;
    private String curName = "";
    private int curLine;

    private static String esc(String s) {
        StringBuilder b = new StringBuilder();
        for (char c : s.toCharArray()) {
            if (c == '\n') b.append("\\n");
            else if (c == '\r') b.append("\\r");
            else if (c == '\t') b.append("\\t");
            else if (c < 32) b.append(String.format("\\x%02x", (int) c));
            else b.append(c);
        }
        return b.toString();
    }

    private void open(Path dir, String rel) throws IOException {
        if (rel.equals(curName)) return;
        if (cur != null) cur.close();
        Path p = dir.resolve(rel);
        Files.createDirectories(p.getParent());
        cur = new PrintWriter(Files.newBufferedWriter(p, StandardCharsets.UTF_8));
        curName = rel;
        curLine = 0;
        cur.print("// allods2.exe decompilado pelo Ghidra - " + rel + "\n\n");
        curLine += 2;
    }

    private void emit(String s) {
        cur.print(s);
        for (int i = 0; i < s.length(); i++) if (s.charAt(i) == '\n') curLine++;
    }

    @Override
    protected void run() throws Exception {
        String[] args = getScriptArgs();
        Path out = Paths.get(args[0]);
        long lo = args.length > 1 ? Long.decode(args[1]) : 0x401000L;
        long hi = args.length > 2 ? Long.decode(args[2]) : 0x57d000L;
        Files.createDirectories(out);

        DecompInterface di = new DecompInterface();
        di.openProgram(currentProgram);
        PrintWriter idx = new PrintWriter(Files.newBufferedWriter(out.resolve("index.tsv"), StandardCharsets.UTF_8));
        PrintWriter cg = new PrintWriter(Files.newBufferedWriter(out.resolve("callgraph.tsv"), StandardCharsets.UTF_8));
        idx.print("addr\tname\tfile\tline\tsize_bytes\tstatus\tdesc\n");
        cg.print("addr\tname\tn_callers\tcallers\tn_callees\tcallees\n");

        FunctionManager fm = currentProgram.getFunctionManager();
        int total = fm.getFunctionCount(), n = 0, failed = 0, game = 0;
        FunctionIterator it = fm.getFunctions(true);
        while (it.hasNext() && !monitor.isCancelled()) {
            Function f = it.next();
            if (f.isExternal()) continue;
            long ea = f.getEntryPoint().getOffset();
            boolean isGame = ea >= lo && ea < hi;
            String rel = (isGame ? "game/g_" : "rest/r_") + String.format("%06x", ea & ~0xffffL) + ".c";
            open(out, rel);
            int startLine = curLine + 1;
            long size = f.getBody().getNumAddresses();
            String status = "ok";
            String comment = f.getComment();
            StringBuilder body = new StringBuilder();
            body.append(String.format("/* ---- 0x%06x %s size=%d%s ---- */\n", ea, f.getName(), size,
                comment != null ? " : " + comment.replace('\n', ' ') : ""));
            try {
                DecompileResults r = di.decompileFunction(f, 90, monitor);
                if (r != null && r.decompileCompleted() && r.getDecompiledFunction() != null) {
                    body.append(r.getDecompiledFunction().getC());
                } else {
                    status = "fail";
                    failed++;
                    body.append("/* decompilacao falhou: ").append(r != null ? r.getErrorMessage() : "null").append(" */\n");
                }
            } catch (Exception e) {
                status = "fail";
                failed++;
                body.append("/* excecao: ").append(e).append(" */\n");
            }
            body.append("\n");
            emit(body.toString());
            idx.printf("0x%06x\t%s\t%s\t%d\t%d\t%s\t%s\n", ea, f.getName(), rel, startLine, size, status,
                comment != null ? esc(comment) : "");

            StringBuilder callers = new StringBuilder(), callees = new StringBuilder();
            int nr = 0, ne = 0;
            for (Function c : f.getCallingFunctions(monitor)) {
                if (nr++ > 0) callers.append(',');
                callers.append(String.format("0x%06x:%s", c.getEntryPoint().getOffset(), c.getName()));
            }
            for (Function c : f.getCalledFunctions(monitor)) {
                if (ne++ > 0) callees.append(',');
                callees.append(String.format("0x%06x:%s", c.getEntryPoint().getOffset(), c.getName()));
            }
            cg.printf("0x%06x\t%s\t%d\t%s\t%d\t%s\n", ea, f.getName(), nr, callers, ne, callees);
            if (isGame) game++;
            if (++n % 500 == 0) println("decompiladas " + n + "/" + total + " (falhas " + failed + ")");
        }
        if (cur != null) cur.close();
        idx.close();
        cg.close();

        PrintWriter st = new PrintWriter(Files.newBufferedWriter(out.resolve("strings.tsv"), StandardCharsets.UTF_8));
        st.print("addr\tlen\ttext\treferenced_by\n");
        int ns = 0;
        DataIterator di2 = currentProgram.getListing().getDefinedData(true);
        while (di2.hasNext()) {
            Data d = di2.next();
            if (!d.hasStringValue()) continue;
            Object v = d.getValue();
            if (v == null) continue;
            String s = v.toString();
            if (s.length() < 3) continue;
            if (s.length() > 400) s = s.substring(0, 400) + "...";
            Set<String> seen = new LinkedHashSet<>();
            for (Reference ref : getReferencesTo(d.getAddress())) {
                Function rf = getFunctionContaining(ref.getFromAddress());
                String rn = rf != null ? String.format("0x%06x:%s", rf.getEntryPoint().getOffset(), rf.getName())
                                       : "data@" + ref.getFromAddress();
                seen.add(rn);
            }
            StringBuilder refs = new StringBuilder();
            int k = 0;
            for (String r : seen) {
                if (k++ > 0) refs.append(',');
                refs.append(r);
                if (k >= 12) break;
            }
            st.printf("0x%06x\t%d\t%s\t%s\n", d.getAddress().getOffset(), s.length(), esc(s), refs);
            ns++;
        }
        st.close();
        println(String.format("A2ExportDecomp: funcoes=%d (jogo %d) falhas=%d strings=%d saida=%s", n, game, failed, ns, out));
    }
}
