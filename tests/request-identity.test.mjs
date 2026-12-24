import test from "node:test"
import assert from "node:assert/strict"
import { requestIdentity } from "../src/marvis/protocol.mjs"

test("requestIdentity 把同一组 id 写进 bus_info", () => {
  const id = requestIdentity(
    { openid: "openid-1", loginType: "2" },
    { model: "deepseek-v4-pro-external", nonce: "nonce-1", conversationId: "conv_abc", responseId: "resp_def" },
  )
  assert.equal(id.agentTag, "main")
  assert.equal(id.scene, "agent_chat")
  assert.equal(id.loginType, "2")
  assert.match(id.busInfo, /marvisConversationID=conv_abc/)
  assert.match(id.busInfo, /marvisResponseID=resp_def/)
  assert.match(id.busInfo, /model=deepseek-v4-pro-external/)
  assert.match(id.busInfo, /nonce=nonce-1/)
  assert.match(id.busInfo, /originOpenID=openid-1/)
})

test("不传 model 时 bus_info 使用目录的默认槽位", async () => {
  const { DEFAULT_MODEL } = await import("../src/context.mjs")
  const id = requestIdentity({ openid: "openid-1" })
  assert.equal(id.model, DEFAULT_MODEL)
  assert.match(id.busInfo, new RegExp(`model=${DEFAULT_MODEL}`))
})
