# RaceHUD

在浏览器中把赛车视频与 GPS 遥测叠加，支持读取 GoPro 原片、带 DJI 遥控器定位数据的视频，也可以搭配外置 DLAP、VBO 日志。核心解析、预览和导出在本机浏览器完成。

当前版本 **[v3.1.6](docs/release-v3.1.6.md)** 支持在手机上重试保存导出的视频。下载失败时，可以打开视频或使用系统分享，无需重新编码。

[v3.1.5](docs/release-v3.1.5.md) 支持赛熊熊 VBO 和 DJI 原始 LRF。分享复盘时可直接发送同场的这两个文件，保留运动数据的视频可尝试自动对齐。

[在线使用](https://power-gloves.github.io/racehud/)

- [3.1.4 更新说明](docs/release-v3.1.4.md) · [3.1.3 更新说明](docs/release-v3.1.3.md) · [3.1.2 图文更新说明与上手教程](docs/release-v3.1.2.md) · [3.1.1 更新说明](docs/release-v3.1.1.md) · [3.1.0 更新说明](docs/release-v3.1.0.md) · [3.0.0 更新说明](docs/release-v3.0.0.md)

![麦浪赛道双车对比，模拟练习数据](docs/releases/3.1.0/duel.jpg)

- [项目上下文与目录职责](CONTEXT.md)
- [已修复问题及待处理清单](docs/project-audit.md)
- [本地测试步骤](docs/local-testing.md)

## 本地运行

需要 Node.js 20 或更新版本，推荐使用支持 WebCodecs 的新版 Chrome / Edge。

```powershell
cd 04-前端应用
npm ci
npm run dev -- --host 127.0.0.1
```

打开 `http://127.0.0.1:5174/`。不需要启动历史后端服务。

```powershell
npm test
npm run build:check
```

`main` 分支推送后由 GitHub Actions 测试、构建并部署 GitHub Pages。生产文件在 `04-前端应用/dist`。

## 使用

1. 点击「添加素材」或直接拖入带 GPS 的视频、视频与 DLAP/VBO 组合，或单独一份日志。仅有日志时点击「赛道复盘」。
2. 视频配日志可尝试智能对齐。支持匹配原日志的 RaceHUD 成片和带可识别加速度的原片。其他视频可手动对齐。
3. 点击右侧缩略图选择布局。调整起跑线可重分圈，点击「恢复」可恢复 DLAP 设备圈号或自动分圈。
4. 点击圈旁的「导出」或右键选圈，设置前后缓冲与冲线红灯。也可导出整个视频或输入起止秒数。新版 Chrome / Edge 会先询问保存位置。行车线距离仅在界面显示。
5. 当视频和 GPS 至少覆盖两圈完整记录时，点击顶部「双圈对比」；选择 A、B 两圈后，可同步播放两段画面、拖动共同进度，并查看叠加行车线。对比页不会修改原视频或导出选择。

新字体许可位于 `04-前端应用/src/assets/fonts`。历史源码、文档中的已知限制见审查清单，不代表所有机型与所有输入格式已经验收。
