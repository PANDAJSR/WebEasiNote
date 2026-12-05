# Emoji 单色字体与渲染

校准目标：EasiNote 5.2.x 官方编辑器预览（WPF / DirectWrite）。

## 现象

同一段 emoji 文本，官方预览与 Web 渲染差异明显：

- 官方 `😀🎉👍🚀❤️🇨🇳👨‍👩‍👧‍👦` 是**单色线稿**：👍 空心轮廓、❤ 空心、国旗是「外框 + 字母」。
- Chromium 默认走 `Segoe UI Emoji` 的 **COLR/CPAL 彩色层**，显示彩色 emoji。
- `zwj` 家庭序列在官方被拆成**多个独立人物**，Chromium 会尝试合成一个家庭字形。
- 官方每个 emoji 的字形步进约 22px（字号 16 时），`Segoe UI Symbol` 只有约 16.6px。

## 方案

内嵌一份**剥离色彩层**的 `Segoe UI Emoji` 子集：

- 删除 `COLR`、`CPAL`、`meta`、`DSIG`，只保留 `glyf` 轮廓。
- 子集化到常见 emoji/符号区间，去掉 `GSUB/GPOS/GDEF`，从而不做 ZWJ/国旗连字，与 DirectWrite 行为一致。
- 转为 `WOFF2`（约 357 KB）并内联为 `data:` URL，避免 Electron `file://` 下的路径问题。
- 以 `@font-face` + `font-display: block` 注册，字体解码完成前不绘制回退字形，避免首帧闪出彩色 emoji。

生成脚本：`scripts/extract-emoji-font.py`

```
python scripts/extract-emoji-font.py C:/Windows/Fonts/seguiemj.ttf src/text/emoji-font.ts
```

生成文件：`src/text/emoji-font.ts`（`EMOJI_FONT_FAMILY`、`EMOJI_FONT_DATA_URL`）。
文本切分与渲染：`src/text/emoji-text.tsx` 的 `renderEmojiText`，已接入主文本、表格、形状内文本、思维导图节点与四线三格。

## 已知差异

- **国旗**：DirectWrite 会把两个区域指示符渲染成「8×12px 空心矩形框 + 两个字母」。字体本身没有国旗连字，Chromium 也不会合成矩形框，因此在 `renderEmojiText` 里用 `FlagBox` 补一个 `0.5em×0.75em`、`1px` 描边、`currentColor` 的内联框（右间距 `0.125em`，基线对齐）。实测与官方位置相差约 1px。
- **组合字符**：官方保留分解形式（`e` + U+0301），Chromium 会 NFC 合成 `é`，导致组合字符行出现字距与字形差异。属于排版引擎行为差异。
- **生僻汉字**：`U+20BB7` 等 CJK 扩展 B 字符由系统回退字体补齐，字形度量与官方不完全一致。

## 许可

字体来自本机安装的 Microsoft `Segoe UI Emoji`（`C:\Windows\Fonts\seguiemj.ttf`）。项目 AGPL 不改变该资源原有版权或再分发许可；如需发布，请自行评估字体授权。生成脚本只在本地运行，生成物为子集化数据。
