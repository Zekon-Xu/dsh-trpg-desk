@echo off
setlocal EnableExtensions
chcp 65001 >nul 2>&1
title TRPG Desk Desktop v2.2.0

set "ROOT_DIR=%~dp0"
if exist "%ROOT_DIR%TRPGDesk.exe" (
  start "" "%ROOT_DIR%TRPGDesk.exe" %*
  exit /b 0
)

set "NODE_BIN=node"
if exist "%ROOT_DIR%runtime\node.exe" (
  set "NODE_BIN=%ROOT_DIR%runtime\node.exe"
)

where "%NODE_BIN%" >nul 2>&1
if errorlevel 1 (
  echo [TRPG Desk Desktop] 未检测到 Node.js v20+ 运行时，请先安装 https://nodejs.org/
  pause
  exit /b 1
)

if exist "%ROOT_DIR%desktop\local-host.mjs" (
  "%NODE_BIN%" "%ROOT_DIR%desktop\local-host.mjs" --host 127.0.0.1 --port 0 --open-browser %*
) else (
  "%NODE_BIN%" "%ROOT_DIR%..\local-host.mjs" --host 127.0.0.1 --port 0 --open-browser %*
)
