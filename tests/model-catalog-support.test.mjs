// tests/model-catalog-support.test.mjs —— 配置合并的展示目录 / 归一化回归锁
//
// 背景：用户配置可能因手工配置或陈旧路由包含 `kimi-k2.5`、`claude-*`、`gpt-5.4*`、
// `glm-5v-turbo-thinking` 等已确认不可用的旧模型；它们属于 `context.mjs` 的
// `isUnavailableModel` 明确判死的**不可用名单**。
//
// 合并策略（0.2.22 起，**不可用 denylist + 其余保留**）：
//   · 删 = 只有 `isUnavailableModel` 判为不可用的条目
//   · 留 = 其余默认表（TABLE）外条目原样保留 —— TABLE 是**对外展示目录**，
//     不是上游可用性全集；`app-auto` 等旧真实槽位上游仍 200，不能误删
//     （见 tests/legacy-model-config.test.mjs）
//   · 归一 = 能落进 TABLE 的（数字下标 `0`…`7` / 旧槽位名 / 旧显示名）仍归一成真实显示名
//
// 硬要求（用户指定，不许妥协）：
//   1. Magpie 的模型**键 / id / name** 必须是真实模型名，绝不能出现内部槽位名
//   2. `apiId` 才允许是上游槽位名
//   3. denylist 条目必须被清除，不得静默改成其他模型
//   4. 旧数组 / 数字下标 / 槽位名 → 真实显示名的兼容不能回归

import test from "node:test"
import assert from "node:assert/strict"

import {
  staticModels,
  providerModels,
  canonicalModelId,
  displayModelId,
  expectedServedModel,
} from "../src/context.mjs"
import { mergeModels } from "../src/hooks/config.mjs"

const defaults = staticModels()
const defaultKeys = Object.keys(defaults).sort()

const UNAVAILABLE_MODELS = [
  "kimi-k2.5",
  "claude-sonnet-4-6",
  "claude-opus-4-6",
  "claude-opus-4-6-thinking",
  "gpt-5.4",
  "gpt-5.4-2026-03-05",
  "glm-5v-turbo-thinking",
]

function unavailableModel(id) {
  return {
    id,
    name: id,
    apiId: id,
    limit: { context: 128_000, output: 32_000 },
    tool_call: true,
    reasoning: true,
  }
}

// ── 1. denylist 条目清除 ─────────────────────────────────────────

test("mergeModels 删除 denylist 中的不可用条目（对象形态）", () => {
  for (const id of UNAVAILABLE_MODELS) {
    const user = { ...defaults, [id]: unavailableModel(id) }
    const merged = mergeModels(defaults, user)
    assert.equal(merged[id], undefined, `失效模型 ${id} 必须被清除`)
    assert.deepEqual(Object.keys(merged).sort(), defaultKeys, "输出键集合应等于默认表")
  }
})

test("mergeModels 删除数组形态末尾多出来的 denylist 条目", () => {
  for (const id of UNAVAILABLE_MODELS) {
    const user = [...Object.values(defaults), unavailableModel(id)]
    const merged = mergeModels(defaults, user)
    assert.equal(merged[id], undefined, `数组末尾的 denylist 条目 ${id} 也必须被清除`)
    assert.deepEqual(Object.keys(merged).sort(), defaultKeys)
  }
})

test("denylist 条目不会被静默改写成其他真实模型", () => {
  const user = { "kimi-k2.5": { id: "kimi-k2.5", name: "kimi-k2.5" } }
  const merged = mergeModels(defaults, user)
  // 不能凭空多出一个指向外部槽位的伪造条目
  assert.equal(Object.keys(merged).includes("kimi-k2.5"), false)
  assert.equal(merged["deepseek-v4.1-flash-external"].apiId, "deepseek-v4-pro-external")
  assert.deepEqual(Object.keys(merged).sort(), defaultKeys)
})

test("denylist 之外的手工槽位保留：TABLE 是展示目录，不是可用性全集", () => {
  const user = {
    "app-auto": {
      id: "app-auto",
      name: "app-auto",
      apiId: "app-auto",
      tool_call: true,
      reasoning: true,
      limit: { context: 1_000_000, output: 32_000 },
    },
  }
  const merged = mergeModels(defaults, user)
  assert.ok(merged["app-auto"], "不在 denylist 里的旧真实槽位不能删")
  assert.equal(merged["app-auto"].id, "app-auto", "原条目不能被改名成默认模型")
  assert.equal(merged["app-auto"].name, "app-auto")
  assert.equal(merged["app-auto"].limit.context, 1_000_000)
  // 展示目录本身不因用户配置变大
  assert.deepEqual(Object.keys(defaults).sort(), defaultKeys)
})

// ── 2. 真实显示名 / 槽位归一保留 ──────────────────────────────────

test("真实显示名保留：默认合并后 key、id、name 三者一致且是真实模型名", () => {
  const merged = mergeModels(defaults, {})
  for (const [key, model] of Object.entries(merged)) {
    assert.equal(model.id, key, `id 必须等于真实显示名（${key}）`)
    assert.equal(model.name, key, `name 必须等于真实显示名（${key}）`)
    assert.notEqual(key, "main-auto", "键不能是内部槽位名 main-auto")
    assert.notEqual(model.id, "main-auto", "id 不能是内部槽位名 main-auto")
    assert.notEqual(model.name, "main-auto", "name 不能是内部槽位名 main-auto")
  }
  assert.equal(
    merged["deepseek-v4.1-flash-external"].apiId,
    "deepseek-v4-pro-external",
    "apiId 才允许是上游槽位名",
  )
})

test("旧槽位名 main-auto 归一成固定映射的显示名，apiId 保留槽位名，用户字段优先", () => {
  const user = {
    "main-auto": {
      id: "main-auto",
      name: "main-auto", // 即使是槽位名，也不能显示到 name
      limit: { context: 2_000_000 },
    },
  }
  const merged = mergeModels(defaults, user)
  assert.equal(merged["main-auto"], undefined, "不能以 main-auto 作为模型键")
  const model = merged["deepseek-v4.1-flash-external"]
  assert.ok(model, "main-auto 必须归一成 deepseek-v4.1-flash-external")
  assert.equal(model.id, "deepseek-v4.1-flash-external")
  assert.equal(model.name, "deepseek-v4.1-flash-external", "name 不能显示成槽位名 main-auto")
  assert.equal(model.apiId, "deepseek-v4-pro-external", "apiId 保留上游槽位名")
  assert.equal(model.limit.context, 2_000_000, "用户改过的 context 必须保留")
  assert.equal(typeof model.limit.output, "number", "用户没改的 output 不能被吃掉")
})

test("用户自定义 name 保留，不会被改回默认显示名", () => {
  const user = {
    "deepseek-v4.1-flash-external": {
      id: "deepseek-v4.1-flash-external",
      name: "我的 V4.1 Flash",
    },
  }
  const merged = mergeModels(defaults, user)
  assert.equal(merged["deepseek-v4.1-flash-external"].name, "我的 V4.1 Flash")
  assert.equal(merged["deepseek-v4.1-flash-external"].id, "deepseek-v4.1-flash-external")
})

// ── 3. staticModels() / providerModels() 可见面 ──────────────────

test("staticModels() 可见 key/id/name 均不含 main-auto；apiId 可以是上游槽位名", () => {
  const models = staticModels()
  for (const [key, model] of Object.entries(models)) {
    assert.notEqual(key, "main-auto")
    assert.notEqual(model.id, "main-auto")
    assert.notEqual(model.name, "main-auto")
  }
  assert.ok(
    Object.values(models).some((m) => m.apiId === "deepseek-v4-pro-external"),
    "apiId 允许是上游槽位名",
  )
})

test("providerModels() 可见 key/id/name 均不含 main-auto；api.id 可以是上游槽位名", () => {
  const models = providerModels()
  for (const [key, model] of Object.entries(models)) {
    assert.notEqual(key, "main-auto")
    assert.notEqual(model.id, "main-auto")
    assert.notEqual(model.name, "main-auto")
    assert.equal(model.id, model.name, "对外 id 与 name 都应是真实模型名")
  }
  assert.ok(
    Object.values(models).some((m) => m.api?.id === "deepseek-v4-pro-external"),
    "api.id 允许是上游槽位名",
  )
})

// ── 4. 旧数字映射不回归 ──────────────────────────────────────────

test("旧数字下标对象键归一成真实显示名（旧路由不回归）", () => {
  // 旧版把模型表持久化成 {"0":..,"1":..}，且 id 又是数字
  const user = Object.fromEntries(
    ["0", "1", "2", "3", "4", "5", "6", "7"].map((key) => [key, { id: key, name: key }]),
  )
  const merged = mergeModels(defaults, user)
  assert.deepEqual(
    Object.keys(merged).filter((k) => /^\d+$/.test(k)),
    [],
    "输出不应残留纯数字键",
  )
  assert.deepEqual(Object.keys(merged).sort(), defaultKeys)
  assert.equal(merged["deepseek-v4.1-flash-external"].apiId, "deepseek-v4-pro-external")
  assert.equal(merged["deepseek-v4-flash-volcengine"].apiId, "deepseek-v4-flash-volcengine")
  assert.equal(merged["hy4-flash"].apiId, "hy4-flash")
})

test("canonicalModelId / displayModelId 的数字与槽位映射不回归", () => {
  assert.equal(canonicalModelId("0"), "deepseek-v4-pro-external")
  assert.equal(canonicalModelId("7"), "hunyuan-turbos-vision")
  assert.equal(canonicalModelId("deepseek-v4-1-flash-261017"), "deepseek-v4-pro-external")
  assert.equal(displayModelId("deepseek-v4-pro-external"), "deepseek-v4.1-flash-external")
  assert.equal(displayModelId("deepseek-v4.1-flash-external"), "deepseek-v4.1-flash-external")
})

// ── 目录范围：只保留 Hy4 与 DeepSeek 真实模型 ─────────────────────

test("展示目录只保留 Hy4 与 DeepSeek 真实模型，不含 preview 与旧厂商条目", () => {
  assert.deepEqual(defaultKeys, [
    "deepseek-v4-flash-official",
    "deepseek-v4-flash-volcengine",
    "deepseek-v4.1-flash-external",
    "deepseek-v4.1-flash-official",
    "hy4",
    "hy4-flash",
  ].sort())
  for (const key of defaultKeys) {
    assert.doesNotMatch(key, /preview/i, `目录不应包含 preview 模型：${key}`)
  }
  for (const removed of [
    "claude-sonnet-4-6",
    "claude-opus-4-6",
    "gpt-5.4-2026-03-05",
    "HY-Vision-2.0-instruct",
    "deepseek-v4-1-flash-261017",
    "main-auto",
  ]) {
    assert.equal(defaults[removed], undefined, `${removed} 不应出现在目录`)
  }
})

// ── 推理挡位：metadata 必须声明，否则 DSH / Codex 的选择器会缺项 ──────────

test("DeepSeek 两条 4.1f 条目声明 low/high/max 三挡（config 形状）", () => {
  for (const name of ["deepseek-v4.1-flash-external", "deepseek-v4.1-flash-official"]) {
    const model = defaults[name]
    assert.ok(model, `缺少模型：${name}`)
    assert.deepEqual(Object.keys(model.variants).sort(), ["high", "low", "max"])
    for (const effort of ["low", "high", "max"]) {
      assert.equal(model.variants[effort].reasoningEffort, effort, `${name} 的 ${effort} 要映射到自身`)
    }
  }
})

test("DeepSeek 两条 4.1f 条目在 provider.models 里也带 variants（Codex 目录来源）", () => {
  const models = providerModels()
  for (const name of ["deepseek-v4.1-flash-external", "deepseek-v4.1-flash-official"]) {
    assert.deepEqual(Object.keys(models[name].variants).sort(), ["high", "low", "max"])
  }
})

test("没有声明 efforts 的条目不凭空给出 variants", () => {
  for (const name of ["deepseek-v4-flash-official", "deepseek-v4-flash-volcengine", "hy4", "hy4-flash"]) {
    assert.equal(defaults[name].variants, undefined, `${name} 不应凭空声明 variants`)
    assert.equal(providerModels()[name].variants, undefined, `${name} 不应凭空声明 variants`)
  }
})

// ─────────────────────────────────────────────────────────────
// 自查探针的「应该服务哪个上游模型」（防降级检测）
// ─────────────────────────────────────────────────────────────

test("expectedServedModel：返回目录声明的真实模型名，未知槽位原样返回", () => {
  assert.equal(expectedServedModel("deepseek-v4-pro-external"), "deepseek-v4.1-flash-external")
  assert.equal(expectedServedModel("deepseek-v4.1-flash-official"), "deepseek-v4.1-flash-official")
  assert.equal(expectedServedModel("hy4"), "hy4")
  assert.equal(expectedServedModel("not-a-slot"), "not-a-slot")
})
