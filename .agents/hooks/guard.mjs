// MineBrowser guard hook for Antigravity (PreToolUse).
// Reads the tool call as JSON on stdin and prints {"decision": ...} on stdout.
//   deny      → forbidden by GEMINI.md (core sources, dangerous system changes, ...)
//   force_ask → risky: always ask the user
//   allow     → safe, lets the agent keep working without a prompt
//   ask       → no opinion: normal approval flow
// Any crash here fails open (Antigravity logs it and continues), so keep it simple.

import { readFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";

const REPO = path.resolve(import.meta.dirname, "..", "..").toLowerCase();
const ENGINE = "d:\\mozbuild\\engine";
const AGENT_HOME = path.join(os.homedir(), ".gemini", "antigravity").toLowerCase();

const EDIT_TOOLS = new Set([
  "edit_file", "write_file", "replace_file_content",
  "multi_replace_file_content", "write_to_file", "notebook_edit",
]);
const CORE_EXT = /\.(c|cc|cpp|cxx|h|hh|hpp|mm|rs|idl|webidl)$/i;

const DENY_COMMANDS = [
  [/\bgit\b[^\n]*\b(push|rebase|filter-branch|filter-repo)\b/i, "Không push/rebase/viết lại lịch sử git (GEMINI.md luật 14)."],
  [/\bgit\b[^\n]*\bcommit\b[^\n]*--amend/i, "Không sửa commit cũ (GEMINI.md luật 14)."],
  [/\b(Set|Add|Remove)-MpPreference\b/i, "Không đổi Windows Defender — hướng dẫn người dùng tự làm (luật 10)."],
  [/\breg(\.exe)?\s+(add|delete|import|copy|restore)\b/i, "Không sửa registry (luật 10)."],
  [/\b(Set|New|Remove)-ItemProperty\b[^\n]*\bHK(LM|CU|CR|U)\b/i, "Không sửa registry (luật 10)."],
  [/\b(netsh|bcdedit|diskpart|Set-ExecutionPolicy|Stop-Computer|Restart-Computer)\b/i, "Không đổi cài đặt hệ thống (luật 10)."],
  [/\bshutdown(\.exe)?\s+\/[srpfh]/i, "Không tắt/khởi động lại máy."],
  [/\bformat(\.com)?\s+[a-z]:/i, "Không format ổ đĩa."],
  [/\bsetx\b|SetEnvironmentVariable\([^)]*['"](Machine|User)['"]/i, "Không đổi biến môi trường hệ thống (luật 10)."],
  [/-Verb\s+RunAs\b/i, "Không chạy với quyền quản trị."],
  [/oauth_creds|google_accounts\.json/i, "Không đụng tới thông tin đăng nhập."],
];
const DOWNLOAD = /(Invoke-WebRequest|\biwr\b|\bcurl(\.exe)?\b|\bwget\b|Start-BitsTransfer|DownloadFile|Invoke-RestMethod|\birm\b)/i;
const BINARY = /\.(exe|msi|zip|7z|rar|bat|cmd|ps1|dll|msix|appx)\b/i;

const ASK_COMMANDS = [
  [/(Remove-Item|\brm\b|\bdel\b|\berase\b|\brd\b|\brmdir\b)[^\n]*(-Recurse|-r\b|-rf\b|-fr\b|\/s\b)/i, "Xoá đệ quy — cần người dùng xác nhận."],
  [/\bgit\b[^\n]*\b(reset\s+--hard|clean\s+-[a-z]*f|checkout\s+--\s|restore\s)/i, "Lệnh git có thể làm mất thay đổi — cần xác nhận."],
  [/\bStart-Process\b/i, "Mở chương trình mới — cần xác nhận."],
];

// Read-only or project-local commands that never need a prompt.
const SAFE_COMMANDS = [
  /^\s*git\s+(status|diff|log|show|add|commit|switch|branch|rev-parse|ls-files|merge\s+--no-ff)\b/i,
  /^\s*(Get-ChildItem|Get-Content|Get-Item|Get-FileHash|Test-Path|Select-String|Resolve-Path|Get-Location|Measure-Object|Get-Date|Get-PSDrive|ls|dir|cat|type|pwd|rg)\b/i,
  /^\s*(\.[\\/])?scripts[\\/](mach|apply|export|fetch|build|package|postprocess)\.ps1\b/i,
  /^\s*node\s+--version\b|^\s*git\s+--version\b/i,
];

function decide(input) {
  const call = input.toolCall ?? {};
  const name = String(call.name ?? "");
  const args = call.args ?? {};

  if (EDIT_TOOLS.has(name)) {
    const target = normalizePath(args.TargetFile ?? args.targetFile ?? args.Path ?? args.path ?? args.NotebookPath);
    if (!target) return { decision: "ask" };
    if (CORE_EXT.test(target)) {
      return { decision: "deny", reason: `Cấm sửa file lõi Gecko (${path.basename(target)}). Dự án không biên dịch lõi — GEMINI.md luật 11. Làm bằng JS/CSS/prefs hoặc dùng skill blocked-protocol.` };
    }
    if (target.includes(`${path.sep}.agents${path.sep}hooks`) || target.endsWith(`${path.sep}.agents${path.sep}hooks.json`)) {
      return { decision: "deny", reason: "Không được sửa hook bảo vệ của dự án." };
    }
    if (isInside(target, REPO) || isInside(target, ENGINE) || isInside(target, AGENT_HOME)) {
      return { decision: "allow" };
    }
    return { decision: "force_ask", reason: `Ghi file ngoài dự án: ${target}` };
  }

  if (name === "run_command") {
    const cmd = String(args.CommandLine ?? args.commandLine ?? args.command ?? "");
    for (const [re, reason] of DENY_COMMANDS) {
      if (re.test(cmd)) return { decision: "deny", reason };
    }
    if (DOWNLOAD.test(cmd) && BINARY.test(cmd)) {
      return { decision: "deny", reason: "Không tự tải file thực thi/nén từ internet (luật 8). Dùng skill blocked-protocol để nhờ người dùng tải bản chính thức." };
    }
    for (const [re, reason] of ASK_COMMANDS) {
      if (re.test(cmd)) return { decision: "force_ask", reason };
    }
    if (!/[;&|`]|\$\(/.test(cmd) && SAFE_COMMANDS.some(re => re.test(cmd))) {
      return { decision: "allow" };
    }
    return { decision: "ask" };
  }

  return { decision: "ask" };
}

function normalizePath(p) {
  if (typeof p !== "string" || !p) return "";
  let s = p.trim().replace(/^"|"$/g, "");
  if (s.startsWith("file://")) {
    s = decodeURIComponent(s.replace(/^file:\/\/\/?/, ""));
  }
  return path.resolve(s).toLowerCase();
}

function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

let out;
try {
  out = decide(JSON.parse(readFileSync(0, "utf8") || "{}"));
} catch (e) {
  out = { decision: "ask", reason: `guard.mjs lỗi: ${e.message}` };
}
process.stdout.write(JSON.stringify(out));
