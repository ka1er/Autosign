# 发版规则

- 版本号唯一来源：`autoSign.js` 头部 `@version`
- 版本格式：`MAJOR.MINOR.PATCH`，测试版加 `-beta.N`；tag 加 `v` 前缀
- `main` 是稳定线（`@updateURL` 指向 main），`beta` 是测试线（`@updateURL` 指向 beta）
- 只有 `main` 测试通过才打 tag 并发布正式 Release；测试版从 `beta` 发 `Pre-release`
- 发版前更新 `CHANGELOG.md`，Release 说明写“新增/修复/注意”
- Release 附件必须上传 `autoSign.js`、`README.md`、`CHANGELOG.md` 三个独立文件
- 本地开发用单独的 `DEV` 条目（`0.0.0-dev`，不写 `@updateURL`），不要直接改正式条目
