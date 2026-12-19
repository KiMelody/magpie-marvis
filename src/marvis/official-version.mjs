// 官方客户端版本探测
//
// 上游会把请求里的 clientVersion / clientPlatformVersion / osVersion 与客户端安装版本
// 做关联校验。这里优先从本机官方安装目录读取当前版本，避免插件默认值随客户端升级漂移。
// 环境变量仍然优先，方便调试和覆盖。

import { readdirSync } from "node:fs"
import { join } from "node:path"
import { release } from "node:os"

const FALLBACK = {
  applicationVersion: "1.60.3800.92",
  agentVersion: "1.60.3800.870",
}

function versionParts(v) {
  return String(v)
    .split(".")
    .map((x) => Number.parseInt(x, 10) || 0)
}

function compareVersion(a, b) {
  const pa = versionParts(a)
  const pb = versionParts(b)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d
  }
  return 0
}

function latestVersionDir(parentDir) {
  try {
    return (
      readdirSync(parentDir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && /^\d+(?:\.\d+){3}$/.test(e.name))
        .map((e) => e.name)
        .sort(compareVersion)
        .at(-1) || ""
    )
  } catch {
    return ""
  }
}

function installRoots() {
  const roots = []
  if (process.env.MARVIS_INSTALL_DIR) roots.push(process.env.MARVIS_INSTALL_DIR)
  const bases = [
    process.env.ProgramFiles,
    process.env["ProgramFiles(x86)"],
    "C:\\Program Files",
    "D:\\Program Files",
    "E:\\Program Files",
  ]
  for (const base of bases) {
    if (base) roots.push(join(base, "Tencent", "Marvis"))
  }
  return [...new Set(roots)]
}

let cached = null

export function officialVersions() {
  if (cached) return cached
  let applicationVersion = ""
  let agentVersion = ""
  for (const root of installRoots()) {
    if (!applicationVersion) applicationVersion = latestVersionDir(join(root, "Application"))
    if (!agentVersion) agentVersion = latestVersionDir(join(root, "MarvisAgent"))
    if (applicationVersion && agentVersion) break
  }
  cached = {
    applicationVersion: applicationVersion || FALLBACK.applicationVersion,
    agentVersion: agentVersion || FALLBACK.agentVersion,
    osVersion: process.platform === "win32" ? `Windows-10-${release()}` : "",
  }
  return cached
}
