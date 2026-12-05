"""从系统安装的 Segoe UI Emoji 生成单色线稿子集字体（WOFF2 + base64）。

官方 WPF 文本栈用 Segoe UI Emoji 的 glyf 轮廓层渲染 emoji（单色线稿），而 Chromium
默认走 COLR/CPAL 彩色层。这里移除色彩表、裁掉未用表并子集化，得到与官方一致的线稿
字形；再转 WOFF2 并内联为 data URL，避免 Electron file:// 下的路径问题。

来源与限制见 enbx_docs/12-Emoji 单色字体.md。用法：
    python scripts/extract-emoji-font.py C:/Windows/Fonts/seguiemj.ttf src/text/emoji-font.ts
"""
import argparse
import base64
import tempfile
from pathlib import Path

from fontTools.ttLib import TTFont
import fontTools.subset

# 覆盖常见 emoji/dingbat/符号区间、组合与呈现选择符、键帽数字。
UNICODE_RANGES = ','.join([
    'U+0023', 'U+002A', 'U+0030-0039', 'U+200D', 'U+20E3',
    'U+2190-21FF', 'U+2300-23FF', 'U+25A0-27BF', 'U+2900-297F', 'U+2B00-2BFF',
    'U+1F000-1FAFF',
])

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('source', type=Path, help='系统 seguiemj.ttf 路径')
parser.add_argument('output', type=Path, help='生成的 TS 模块路径')
args = parser.parse_args()

if not args.source.exists():
    raise SystemExit(f'找不到源字体：{args.source}')

with tempfile.TemporaryDirectory() as tmp:
    subset_ttf = Path(tmp) / 'emoji-subset.ttf'
    subset_woff2 = Path(tmp) / 'emoji-subset.woff2'
    # 去掉色彩层与可选表，只保留 glyf 线稿；关掉布局特性以保持与 DirectWrite 一致
    # 的「不做 ZWJ/国旗连字」行为。
    fontTools.subset.main([
        str(args.source),
        f'--unicodes={UNICODE_RANGES}',
        '--layout-features=',
        '--drop-tables+=COLR,CPAL,GSUB,GPOS,GDEF,meta,DSIG',
        f'--output-file={subset_ttf}',
    ])
    font = TTFont(subset_ttf)
    font.flavor = 'woff2'
    font.save(subset_woff2)
    data = subset_woff2.read_bytes()

encoded = base64.b64encode(data).decode('ascii')
chunks = [encoded[i:i + 120] for i in range(0, len(encoded), 120)]
args.output.write_text(
    '// 由 scripts/extract-emoji-font.py 生成；来源及限制见 enbx_docs/12-Emoji 单色字体.md\n'
    "export const EMOJI_FONT_FAMILY =\n"
    "  '\"WebEasiNote Emoji Mono\", \"Segoe UI Symbol\", \"Segoe UI Emoji\", "
    "\"Apple Color Emoji\", \"Noto Color Emoji\", sans-serif'\n"
    'const fontBase64 = [\n' + ''.join(f"  '{chunk}',\n" for chunk in chunks) + "].join('')\n"
    "export const EMOJI_FONT_DATA_URL = 'data:font/woff2;base64,' + fontBase64\n",
    encoding='utf-8',
)
print(f'wrote {args.output} ({len(data)} bytes woff2, {len(encoded)} bytes base64)')
