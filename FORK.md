# 本 fork 的维护说明

本仓库是 [jixing475/magpie-marvis](https://github.com/jixing475/magpie-marvis) 的个人维护 fork，包名改为 `magpie-marvis`，版本从 `0.3.4` 起独立维护；0.3.5 起模型目录收敛到 Hy4 与 DeepSeek 实测可调用模型，旧路由按别名迁移。

## 相对上游的改动

1. `native/marvis_beacon_shim.c`
   - 在加载 `beacon_wrapper.dll` 之前，先按同目录路径加载 `qimei.dll`。
   - 运行时解析 `qimei.dll` 的 PE 导入表，找到 `VERSION.dll` 的 `GetFileVersionInfoSizeA` 和 `GetFileVersionInfoA` 两个 IAT 项，替换为返回 0 的桩函数，并设置 `SetLastError(1812)`。
   - 目的：官方 `MarvisAgent.exe` 没有 PE 版本资源，`qimei.dll` 读取不到版本信息；插件宿主 `magpie-bun.exe` 带 Bun 版本资源时，生成的 uskey 会被上游判定为客户端异常并返回 HTTP 403 / `4100404`。hook 后插件侧与官方客户端保持相同结果。
   - 不硬编码 IAT 偏移，按 DLL 名和函数名动态匹配；状态输出增加 `hookOk`、`hookSlots`、`hookErr` 字段，便于诊断。
2. `src/marvis/official-version.mjs`（新增）
   - 从本机官方客户端安装目录读取 `Application` 与 `MarvisAgent` 的最新版本目录。
   - 支持 `MARVIS_INSTALL_DIR`、`MARVIS_APP_VERSION`、`MARVIS_CLIENT_VERSION`、`MARVIS_CLIENT_PLATFORM_VERSION`、`MARVIS_OS_VERSION` 覆盖。
3. `src/marvis/fingerprint.mjs`、`src/marvis/protocol.mjs`
   - 使用 `officialVersions()` 提供的真实客户端版本与系统版本，替换原先写死的版本号。
4. `src/marvis/desktop.mjs`
   - 支持新版官方客户端的 cookie 串字段顺序：`openid`、`refreshtoken`、`logintype`、`access_token_expire_time`、`accesstoken`，并保留旧格式解析。
5. `package.json`、`registry-entry.json`、`scripts/publish-npm.mjs`、`README.md`、`CHANGELOG.md`
   - 更新为本 fork 的包名、仓库地址、版本号与变更记录。

## native DLL 不随仓库分发

上游仓库的 `.gitignore` 忽略 `native/*.dll`，本 fork 保持一致，不提交任何 DLL 或腾讯客户端文件。

需要自行准备的文件：

- `native/beacon_wrapper.dll`
- `native/beacon_sdk.dll`
- `native/qimei.dll`

它们来自本机已安装的官方 Marvis 客户端，通常在客户端安装目录的 `win32-native/` 或主程序目录中。复制到本仓库或已安装插件的 `native/` 目录即可。

`beacon_shim.dll` 由本仓库源码编译生成：

### 方式一：MSVC x64

```bat
cl /nologo /LD /O2 /W3 native\marvis_beacon_shim.c /Fe:native\beacon_shim.dll /link /MACHINE=X64
```

### 方式二：MinGW-w64 x64

```bat
gcc -shared -O2 -o native\beacon_shim.dll native\marvis_beacon_shim.c
```

如果使用 MinGW-w64 UCRT 工具链编译，生成的 `beacon_shim.dll` 会依赖 `libmcfgthread-1.dll`，需要把该运行时 DLL 一并放到 `native/` 目录，或改用 MSVC 编译避免额外运行时依赖。

### 安装与更新

```bash
magpie plugin add github:KiMelody/magpie-marvis
```

通过 GitHub 源安装后，插件目录不包含任何 `native/*.dll`。把上面三个腾讯 DLL 复制到已安装插件的 `native/` 目录，再按上面的命令生成 `beacon_shim.dll`。也可以用环境变量 `MARVIS_NATIVE_DIR` 指向一个已经放好这些 DLL 的目录，插件会优先使用该目录。

## 验证建议

1. 启动或重启 magpie 插件宿主，调用一次 `marvis/...` 模型。
2. 在 `usage.jsonl` 中确认对应记录为 `provider=marvis`、`status=200`、`upstream_status=200`。
3. 若仍返回 403 / `4100404`，检查 `native/qimei.dll` 是否与实际加载模块一致，以及 `beacon_shim.dll` 的 `marvis_shim_status` 中 `hookOk` 是否为 `true`、`hookSlots` 是否大于 0。
