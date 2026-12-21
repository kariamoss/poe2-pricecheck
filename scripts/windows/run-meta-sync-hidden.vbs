Option Explicit

Dim fso, shell, scriptDir, repoRoot, tsxCli, entryScript, nodeExe, cmd, exitCode

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
repoRoot = fso.GetParentFolderName(fso.GetParentFolderName(scriptDir))
tsxCli = repoRoot & "\node_modules\tsx\dist\cli.mjs"
entryScript = repoRoot & "\scripts\meta-publish-local.ts"

If Not fso.FileExists(tsxCli) Or Not fso.FileExists(entryScript) Then
    WScript.Quit 1
End If

nodeExe = "node.exe"
If fso.FileExists("C:\Program Files\nodejs\node.exe") Then
    nodeExe = "C:\Program Files\nodejs\node.exe"
End If
shell.CurrentDirectory = repoRoot
cmd = """" & nodeExe & """ """ & tsxCli & """ --conditions=development """ & entryScript & """"

' WindowStyle 0 = hidden (no console flash), waitOnReturn = True
exitCode = shell.Run(cmd, 0, True)
WScript.Quit exitCode
