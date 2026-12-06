# 03 Slide 结构与通用规则

## 3.1 Slide 顶层结构

常见结构：

```xml
<Slide>
  <Id>...</Id>
  <Width>1280</Width>
  <Height>720</Height>
  <Background>...</Background>
  <TransitionKey>Fade</TransitionKey>
  <Duration>5000000</Duration>
  <AnimationOrders>
    <Item>...</Item>
  </AnimationOrders>
  <Elements>...</Elements>
</Slide>
```

当前实现读取字段：
- `Id`
- `Width`/`Height`
- `Background`
- `TransitionKey`
- `Duration`
- `AnimationOrders`
- `Elements`

## 3.2 背景解析

支持两种来源：
- `Background/ColorBrush`：纯色背景
- `Background/ImageBrush/Source`：背景图，`id://xxx` 形式

规则：
- 默认背景色 `#ffffff`
- `Source` 会去掉 `id://` 前缀，得到资源 ID

## 3.3 过渡动画字段

字段：
- `TransitionKey`
- `Duration`

当前转换规则：
- `Duration` 视为 ticks（100ns）
- `durationMs = round(Duration / 10000)`

示例：
- `5000000` -> `500ms`

## 3.4 顶层元素分发

`Elements` 下按标签名分发到解析器。

当前已实现类型：
- `Text`
- `Shape`
- `Picture`
- `Video`
- `Table`
- `Group`
- `Topic`
- `Cylinder`
- `Cone`
- `Cube`
- `GeometryElement`
- `MathFormula`
- `RuledPaper`

## 3.5 元素动画（Animations）

Slide 级别：
- `AnimationOrders/Item`：动画 ID 顺序，优先级高于 `Animation/Number`

元素级别（每个元素可选 `Animations/Animation`）：
- `Id`
- `Type`（如 `FadeIn`/`FadeOut`/`Flicker`/`DiagonalWipeIn`/`BlindIn`/`TranslateIn`/`TranslateFadeIn`/`ScaleIn`）
- `Category`（`Appearance`/`Disappearance`/`Emphasis`）
- `Effect`（如 `In`）
- `Orientation`（如 `LeftToRight`、`RightBottomToLeftTop`）
- `Direction`（如 `Vertical`、`Horizontal`，用于 `BlindIn`）
- `Path`（路径动画字符串，样例中 `TranslateIn` 可出现，如 `M1280,0L1280,0 0,0`）
- `Children/Animation`（如 `TranslateFadeIn` 下可包含 `FadeIn` 与 `Line` 子动画，位移常在 `Line/Path`）
- `Trigger`（当前消费 `Click` / `Before` / `After`）
- `TriggerSource`（可选，表示需点击指定元素才触发）
- `Number`
- `Start` / `End`
- `StartSize` / `EndSize`（如 `0,0` -> `1,1`，用于缩放类进入动画）
- `Duration` / `Delay`（ticks）
- `RepeatBehavior`
- `TargetId` / `ElementId`

当前转换规则：
- `Duration`、`Delay` 视为 ticks（100ns）
- `durationMs = round(Duration / 10000)`
- `delayMs = round(Delay / 10000)`

当前播放规则：
- 幻灯片区域点击或“下一页”按钮优先推进一组点击动画（一个 `Click` 及其后续 `Before/After` 链）
- 若时间线起始为 `Before/After`（即首个 `Click` 之前存在动画），这段前置链会作为首组在进页时自动启动
- 当该组 `Click` 动画含 `TriggerSource` 时，普通空白点击不会触发，需点击对应元素触发
- 当下一组为 `TriggerSource` 且未被对应元素触发时，“下一页”与键盘前进不会被其阻塞；若其后仍有普通 `Click` 分组，会自动跳过该组并继续触发后续分组
- 被自动跳过的 `TriggerSource` 分组不会在“跨过去”时执行（仅在停留于该步并点击对应源元素时才会执行）
- 被自动跳过后，后续点击对应源元素仍可补触发该组；该补触发不回退也不打断当前“下一页”步进
- `Before`：与上一条动画同一开始时刻触发（受自身 `Delay` 影响）
- `After`：在上一条动画结束后触发（再叠加自身 `Delay`）
- “上一页”按钮优先回退一条点击步（回到上一个 `Click` 分组结束态）
- 回退动画时采用硬切（不播放过渡，不重播动画）
- 若元素通过带 `TriggerSource` 的进入动画出现过，则后续回退点击步时保持可见（不因回退而再次隐藏）
- 键盘方向键（←/↑/→/↓）与翻页按钮使用同一动画步进逻辑
- 仅当前页应用元素动画样式
- 若元素存在进入类动画（如 `FadeIn`、`DiagonalWipeIn`、`BlindIn`、`TranslateIn`、`TranslateFadeIn`），初始默认隐藏
- 当前已消费并可见生效：`FadeIn/FadeOut`、`Flicker`、`DiagonalWipeIn`、`BlindIn`、`TranslateIn`、`TranslateFadeIn`、`ScaleIn`，以及官方 Office 转换器枚举里的入场/退出、滤镜和强调预设（`Fly`、`Blinds`、`Dissolve`、`RandomLine`、`Spiral`、`Wipe`、`Whirl`、`Bounce`、`Drop`、`Flow`、`Cycle`、`Scale`、颜色/脉冲/翻转等）。扩展预设按网页可用的变换、裁剪与滤镜近似呈现，尚未通过官方播放器逐效果对照。
- `DiagonalWipeIn` 当前支持方向：`LeftToRight`、`RightToLeft`、`TopToBottom`、`BottomToTop`、`LeftTopToRightBottom`、`RightTopToLeftBottom`、`LeftBottomToRightTop`、`RightBottomToLeftTop`
- `BlindIn` 当前支持方向：`Direction=Vertical/Horizontal`（渲染为等分条带同步展开的百叶窗遮罩）
- `TranslateIn` 当前支持方向：`LeftToRight`、`RightToLeft`、`TopToBottom`、`BottomToTop`、`LeftTopToRightBottom`、`RightTopToLeftBottom`、`LeftBottomToRightTop`、`RightBottomToLeftTop`（从页面外区域移入到目标位置）
- `TranslateIn` 按 `Path` 直线端点计算位移；没有路径时按 `Orientation` 从页面外移入
- `TranslateFadeIn` 当前支持方向：同 `TranslateIn`；渲染为“位移 + 透明度”联动浮现
- `TranslateFadeIn` 优先读取父级 `Animation/Path`，若为空则回退读取 `Children/Animation(Type=Line)/Path` 作为位移向量（如 `M0,-150L0,-150 0,0`）
- `ScaleIn` 支持读取 `StartSize` / `EndSize`（`x,y`）和 `Center` 缩放锚点（默认 `0,0 -> 1,1`）
- 所有 CSS 动画播放时读取 `RepeatBehavior`、`Frequency`、`AccelerationRatio` 和 `DecelerationRatio`；未知的 `Type` 不会按 `Emphasis` 错播成闪烁
- `Flicker` 执行后会落在可见亮态（不会回退到隐藏态）
- `RandomizedLinesInEffect` 是课件实际保存的“线条”入场类型，不能只识别 Office 转换器里的 `RandomLine`。按 `Direction=Horizontal/Vertical` 使用随机条纹遮罩揭示，点击前隐藏，点击后保持可见；不将其近似为位移、模糊或淡入。
- 真实样本 `2.2专题二 中东地区.enbx` 第 5 页有 16 条动画、12 个点击组，其中 4 段正文使用 `RandomizedLinesInEffect`，整份课件共 17 处。该类型可保存 `Start=1`、`End=0`，这两个值不能直接当成元素入场时的不透明度；初始隐藏仍按 `Category=Appearance` 处理。回归夹具仅保留动画字段、ID、顺序和组层级，不包含课件图像资源。
- 兼容规则：当 `TargetId` 无法匹配到页面元素时，会回退到动画所属元素 `Id` 进行绑定
- 每页动画步进状态会保留，切到其他页再返回时继续保持原步骤结果

## 3.6 Group 的特殊规则

`Group` 当前行为：
- 解析 `X/Y` 作为子元素整体偏移
- 递归解析 `Group/Elements`
- 支持 `Group Rotation`：按组几何中心做复合仿射变换（组旋转 × 子元素旋转/位置），
  宽高缺省时按未旋转子元素外接矩形推算；旋转后的子元素坐标、尺寸和角度写回扁平模型。
- 组自身的 `IsLocked`/`CanClone`/`Hyperlink` 向缺少个体值的后代传播。
  组合解组和专用组坐标选框仍未实现。

## 3.7 参数识别与问题上报

解析器对每种元素有“已知参数白名单”。

当遇到：
- 未支持元素类型 -> `unknown-element`
- 已知元素里的未知字段 -> `unknown-parameter`

这些问题会挂到 `SlideData.issues` 并在 UI “问题”面板展示。
