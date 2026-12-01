# 发版规则

- 版本号唯一来源：`autoSign.js` 头部 `@version`
- 版本格式：`MAJOR.MINOR.PATCH`，测试版加 `-beta.N`；tag 加 `v` 前缀
- 全仓库统一单主干 `main`（不再维护长期 `beta` 分支）；测试版直接在 `main` 上打 `vX.Y.Z-beta.N` 并勾选 GitHub `Pre-release`，稳定版通过 Release `Latest` 冻结保存
- 发版前更新 `CHANGELOG.md`，Release 说明写“新增/修复/注意”
- Release 附件必须上传 `autoSign.js`、`README.md`、`CHANGELOG.md` 三个独立文件
- 本地开发用单独的 `DEV` 条目（`0.0.0-dev`，不写 `@updateURL`），不要直接改正式条目
