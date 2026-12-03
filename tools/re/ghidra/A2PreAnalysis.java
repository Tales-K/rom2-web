// Liga analisadores extras antes da analise automatica (headless -preScript).
// @category A2RE
import ghidra.app.script.GhidraScript;

public class A2PreAnalysis extends GhidraScript {
    @Override
    protected void run() throws Exception {
        String[] on = {
            "Decompiler Parameter ID",
            "Windows x86 PE RTTI Analyzer",
            "Function ID",
            "Non-Returning Functions - Discovered",
            "Stack",
            "Windows x86 PE Exception Handling",
            "Windows x86 PE Data Type Archive Analyzer"
        };
        for (String a : on) {
            try {
                setAnalysisOption(currentProgram, a, "true");
                println("analyzer ON: " + a);
            } catch (Exception e) {
                println("analyzer N/A: " + a + " (" + e.getMessage() + ")");
            }
        }
    }
}
