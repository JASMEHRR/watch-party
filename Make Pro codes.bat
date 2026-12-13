@echo off
rem Makes OnePieceIt Pro codes. The codes are saved in private\pro-codes.csv on this computer.
rem Only their hashes go to the site (public\pro-codes.json), uploaded for you with git.
cd /d "%~dp0"
echo.
echo   OnePieceIt Pro codes
echo.
set COUNT=1
set /p COUNT=How many codes? Press Enter for 1: 
set DAYS=30
set /p DAYS=Days each code lasts from first use, 0 for forever. Press Enter for 30: 
set NOTE=
set /p NOTE=Who is it for? Optional, press Enter to skip: 
if "%DAYS%"=="0" (
  node tools\pro-codes.mjs new %COUNT% --lifetime --note "%NOTE%"
) else (
  node tools\pro-codes.mjs new %COUNT% --days %DAYS% --note "%NOTE%"
)
echo.
pause
