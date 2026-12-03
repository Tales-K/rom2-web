@echo off
rem uso: run_ghidra.cmd <args do analyzeHeadless>  (caminhos 8.3 por causa do espaco em "TALES K")
set "JAVA_HOME=C:\Users\TALESK~1\Tools\jdk21\jdk-21.0.12.1+1"
set "PATH=%JAVA_HOME%\bin;%PATH%"
call "C:\Users\TALESK~1\Tools\ghidra\ghidra_12.1.4_PUBLIC\support\analyzeHeadless.bat" %*
