// tests/model-alias.test.mjs —— 旧模型 ID / 旧显示名的兼容映射
//
// 0.2.x 的 config.models 是数组，magpie 把它持久化成了下标 "0"…"7"；
// 旧路由组仍引用 marvis/0，请求体里的 model 也是 "0"，上游 400 无效模型 id。
// loader 必须把它归一成真正的槽位名。
//
// 0.3.5 起目录只保留 Hy4 与 DeepSeek 系列真实模型，旧条目按固定别名迁移。

import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

import { MODEL_ALIASES, canonicalModelId, displayModelId, DISPLAY_BY_SLOT } from "../src/context.mjs"

test("数字 ID 按冻结的旧 TABLE 顺序映射到槽位名", () => {
  assert.equal(canonicalModelId("0"), "deepseek-v4-pro-external")
  assert.equal(canonicalModelId("1"), "deepseek-v4-pro-external")
  assert.equal(canonicalModelId("2"), "deepseek-v4-flash-volcengine")
  assert.equal(canonicalModelId("3"), "hy4-flash")
  assert.equal(canonicalModelId("7"), "hunyuan-turbos-vision")
  assert.equal(canonicalModelId("deepseek-v4-1-flash-261017"), "deepseek-v4-pro-external", "旧默认显示名迁到固定槽位")
  assert.equal(Object.keys(MODEL_ALIASES).length, 8)
})

test("真实槽位名 / 未知 ID 原样返回", () => {
  assert.equal(canonicalModelId("hy4"), "hy4")
  assert.equal(canonicalModelId("deepseek-v4-pro-external"), "deepseek-v4-pro-external")
  assert.equal(canonicalModelId("deepseek-v4.1-flash-official"), "deepseek-v4.1-flash-official")
  assert.equal(canonicalModelId("not-a-model"), "not-a-model")
  assert.equal(canonicalModelId(undefined), "")
})

test("loader 确实调用了归一函数（改回不调用会 400）", () => {
  const source = readFileSync(new URL("../src/hooks/loader.mjs", import.meta.url), "utf8")
  assert.match(source, /canonicalModelId/)
  assert.match(source, /json\.model = canonical/)
})

test("旧显示名 deepseek-v4-pro-202606 仍能归一（改名不打断已有路由）", () => {
  assert.equal(canonicalModelId("deepseek-v4-pro-202606"), "deepseek-v4-pro-external")
})

test("目录里的 DeepSeek v4.1 与 v4 是不同槽位，不会塌成同一个模型", () => {
  assert.equal(canonicalModelId("deepseek-v4.1-flash-external"), "deepseek-v4-pro-external")
  assert.equal(canonicalModelId("deepseek-v4.1-flash-official"), "deepseek-v4.1-flash-official")
  assert.equal(canonicalModelId("deepseek-v4-flash-volcengine"), "deepseek-v4-flash-volcengine")
  assert.equal(canonicalModelId("deepseek-v4-flash-official"), "deepseek-v4-flash-official")
  assert.notEqual(
    canonicalModelId("deepseek-v4.1-flash-official"),
    canonicalModelId("deepseek-v4-flash-official"),
    "v4.1 与 v4 不能合并",
  )
  assert.equal(displayModelId("deepseek-v4-pro-external"), "deepseek-v4.1-flash-external")
  assert.equal(displayModelId("deepseek-v4.1-flash-official"), "deepseek-v4.1-flash-official")
})

test("旧槽位 / 旧显示名仍能归一（改名不打断已有路由）", () => {
  assert.equal(canonicalModelId("main-auto"), "deepseek-v4-pro-external")
  assert.equal(canonicalModelId("deepseek-v4-1-flash-261017-antidowngrade"), "deepseek-v4-pro-external")
  assert.equal(canonicalModelId("deepseek-v4-1-flash-261017 (防降级)"), "deepseek-v4-pro-external")
  assert.equal(canonicalModelId("hy3"), "hy4-flash")
  assert.equal(canonicalModelId("deepseek-v4-flash-ga-260731"), "deepseek-v4-flash-volcengine")
  assert.equal(canonicalModelId("HY-Vision-2.0-instruct"), "hunyuan-turbos-vision")
})

test("目录不包含带 preview 的槽位，也不保留被替换的旧厂商条目", () => {
  for (const slot of Object.keys(DISPLAY_BY_SLOT)) {
    assert.doesNotMatch(slot, /preview/i, `槽位 ${slot} 不应带 preview`)
  }
  for (const name of Object.values(DISPLAY_BY_SLOT)) {
    assert.doesNotMatch(name, /preview/i, `显示名 ${name} 不应带 preview`)
  }
  assert.equal(Object.keys(DISPLAY_BY_SLOT).length, 6)
})

test("模型显示名必须是纯 ASCII —— 非 ASCII 会让部分客户端（Copilot）在回复阶段卡死", () => {
  // issue #15：显示名带全角括号与空格时，VS Code Copilot 选它会一直停在回复中，DSH 下正常。
  for (const [slot, name] of Object.entries(DISPLAY_BY_SLOT)) {
    assert.match(name, /^[\x20-\x7e]+$/, `槽位 ${slot} 的显示名含非 ASCII 字符：${name}`)
  }
})
