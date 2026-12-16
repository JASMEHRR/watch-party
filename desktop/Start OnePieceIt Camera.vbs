' Start OnePieceIt Camera with no console window. Double-click it, or pin it to Start or the taskbar.
' It rebuilds the window first (under a second) so the newest version always runs.
Dim shell, fso, dir
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = dir
shell.Run "cmd /c npm run build", 0, True
shell.Run """" & dir & "\node_modules\electron\dist\electron.exe"" """ & dir & """", 0, False
