# TextMatch 与 GapFilling 保存及交互契约

依据安装版本 `EasiNote5_5.2.4.10148/Main/EasiNote.Activity.dll` 的静态托管检查及定向 ILSpy 反编译。程序集版本 5.2.4.0，SHA-256 `236058a07a567c197b3736b7659ab8f269d940b703a2b0dbc15243a0e431ec68`，MVID `6e78932a-5af0-4ab4-a10c-c17e6aa7c52c`。没有执行官方活动或验证屏幕行为。

REA 原始 Evidence：程序集 `ev_55dec193baf3f810e29cdc666a0b4afcead969a3c578303cd40fd40b420ce59e`；定向成员 `ev_7d649d6a45257295edfef672b568d60ac4fcb3f0869f69be0f1bca1841fc8d2d`。成员选择覆盖 TextMatchItemInfo、TextMatchActivityBehaviorController、GapFillingActivityBehaviorController、FillingContent、StemContent、GapFillingActivityHotspotsMaker，未解析外部依赖或执行 CIL。

## TextMatch

`TextMatchActivityConfigInfo` 保存为 `TextMatchConfig`，集合字段 `MatchItems`，项契约 `TextMatchItem`：

| 字段 | 含义 |
| --- | --- |
| Id | 有效配对的 ActivityContainer 元素 ID |
| Text | 容器描述文本 |
| MatchId | ActivityMaterial 元素 ID |
| MatchText | 素材描述文本 |
| IsInvalid | 干扰素材；不生成容器，仍生成 MatchId 素材 |

`Content`、`Chars`、`MatchContent`、`MatchChars` 未标注 SaveInfoMember，不应从 Config 假设存在内嵌富文本。实际元素内容由关联元素读取。

`TextMatchActivity.CreateActivityElements` 确认 Id/MatchId 的角色。`TextMatchActivityBehaviorController` 继承 `ActivityDragBehaviorController<TextMatchActivityConfigInfo>`：拖放先摆放，`CheckAnswer()` 才判断，错误素材回到原位置。不是连线配对。相同纯文本容器可互换其答案；纯文本素材还可按 trim 后文本匹配，内嵌元素需要排除。

`TextMatchActivityHotspotsMaker.Get()` 在容器左边生成 463×101（乘幻灯片比例）的热点，并受模板 HotspotInfo.RelativeOffset 影响；不是整个容器矩形。现有纯运行时模块不猜测此偏移，调用方需提供正确热点或展示独立配对面板。

## GapFilling

`GapFillingActivityConfigInfo` 保存为 `GapFillingConfig`：`Stem` 与 `InvalidItems`。Stem 契约有 `Id`（唯一容器元素）、`Paragraphs`；每个 Paragraph 有 `Contents`：

| 内容契约 | 字段 |
| --- | --- |
| PlainContent | Text |
| FillingContent | Items（FillingItem 集合）、可空整数 TieNumber |
| FillingItem | Id（素材元素 ID）、Name（C# 属性 DisplayName） |

`InvalidItems` 为干扰素材，必须关联并允许拖动，但不作为答案。`GapFillingActivity.ReadStemInfo()` 把每个 FillingContent 替换为一个带 ActivityCharSaveInfo 扩展的文本 run，两边各插入空格。Stem.Id 指向包含整段题干的单个容器，空白自身没有元素 ID。

`GapFillingActivityHotspotsMaker.Get()` 强制布局文本编辑器，从 `GetExtCharBounds<ActivityChar>()` 按顺序取得矩形，再加上文本编辑器和容器偏移，Y 减 7、宽加 8、高加 5。`GapFillingHotspotsManager` 根据摆放更新下划线可见性。不能把整个 Stem 容器当作一个空白热点。

`GapFillingActivityBehaviorController.CheckAnswer()` 显式检查每个空白。相同 TieNumber 的空白共享可接受答案 ID/纯文本，但文本使用次数不能超出该编号下原始答案文本的出现次数。公式不参与文本等价与文本次数统计。错误答案留在原位置并显示错误提示。

## 新模块接入

`parseMatchingConfig(key, config)` 返回 `categories`、`diagnostics`、`matching` 和 `linkedElements`。解析支持直接契约节点、Config 包装以及采用保存字段名的 JSON 对象；JSON 的具体历史序列化变体尚无真实样本验证。

- `matching.targets`：TextMatch 的目标 ID 等于容器 ID；GapFilling 的目标为合成 `${stemId}:gap:${index}`，`containerId` 才是真实元素 ID，`hotspotIndex` 按 FillingContent 出现次序编号。
- `matching.materials`：所有答案和干扰素材。
- `matching.paragraphs`：有序文本/空白片段，在保存题干区域内排版空位，使用实际 DOM 矩形作为拖放目标。
- `linkedElements`：验证真实元素唯一性、角色、activityId 和组合限制；填空时不要按合成目标 ID 验证容器。
- `categories` 仅供旧公共结构兼容；不能据此调用分类判题或生成填空热点。
- `placeMatchingMaterial(config, placements, materialId, targetId | null)`：不可变地移动素材、替换目标占用或退回素材区；不即时判题。
- `checkMatchingAnswers(config, placements, plainText?)`：返回正确、错误、空目标及 complete。plainText 是真实元素 ID 到已确认无公式/内嵌对象的文本映射；省略时保守地按 ID 检查。
- `clearWrongMatchingPlacements(config, placements, checked)`：仅 TextMatch 退回错误素材；GapFilling 保留。

当前 `ActivityDefinition.matching` 已接入解析器并验证 linkedElements。`MatchingActivity` 直接在画布上渲染保存素材和题干，替换原素材显示以免重复。配对热点按官方尺寸与模板偏移生成，填空按题干片段在保存题干区域排版；使用空位 DOM 矩形命中，按幻灯片缩放换算拖动位移与吸附坐标。支持已放置素材重新抓取、点击选择、取消拖动、显式检查/重置，WeakMap 会话跨挂载保存 placements 及空位外自由坐标；播放选择恢复保存外观并暂停交互。图片或旧 Contents 复用活动元素渲染器。检查按钮与全部正确庆祝使用官方位图：`CheckAnswerControl` 的 194×74 绿色胶囊顶部居中，`TrueTip` 的 284×284 绿圆、196×150 对勾与「全部正确」42px，按 `TrueTipAnimation` 的 1.5→0.9→1.1→1.0 弹入、1.1s 后飞向 EndPoint 并缩到 0.5；右侧为 `ActivityResetControl` 的 79×82 mini reset。检查按钮由 `ActivityDragBehaviorController.Completed()` 在全部热点填满后挂载；点击后按 `CheckAnswerAnimation` 做 0.1s 缩到 0.96、再 0.25s 放大到 1.2 并淡出，动画结束后才开始 TrueTip。TextMatch 全部正确时播放 `AllTrue`；存在错误时不显示逐空位标记，只播放 `CheckAnswer_Wrong`（moveback）并把错误素材动画退回原位置。GapFilling 存在错误时保留摆放，只为已放置素材按热点顺序每 0.3s 弹出官方 `AnswerTip` 矢量图标（72×72 设计尺寸，绿色对勾 `#6CCA59` / 红色叉 `#E10006`，2px 白描边，贴在素材右下角内缩 10 设计像素；`AnswerTipAnimation` 的 2→1 缩放、0→1 淡入、0.3s）并逐个播放 right/wrong2；全部正确时不显示逐空位标记，只弹 TrueTip。重新拖动、修改摆放或重置会清除旧结果并重新挂载检查按钮。运行时尚未包含 ActivityChar 富文本测量与完整开场/完成动画状态机；屏幕阅读器仍保留隐藏的状态文字。TextMatch 完成要求所有目标均正确填入；这是查看器的明确完成条件，未复刻官方 CheckAnswer 对空目标的宽松分支。

新增测试 `tests/activity-matching.test.ts` 验证真实字段/角色、干扰项、目标替换、延后检查、纯文本等价、并列答案交换/计数、无效配置及旧 JSON 字段结构。

画布吸附按松手时移动后的素材矩形判断：素材中心或指针进入空位，或重叠面积达到较小矩形面积的 25% 时接受；多个目标优先素材中心命中及较大重叠。这仍是查看器的命中策略；官方调用 `RectsUtil.GetMaxIntersectRect`，该工具的阈值尚未核实。空位坐标在排版更新后重新测量，填空居中吸附，配对右边缘对齐。GapFilling 未完成检查时在素材右下角显示官方对勾/叉矢量图标，避免被素材遮挡；TextMatch 不显示逐空位标记，只让错误素材退回。填空错误素材保留，开始拖动或修改摆放后清除旧检查结果。

### 官方拖动及主题几何证据（5.2.4.10148）

- `ActivityDragBehaviorController.Material_DragCompleted` 在未命中热点时调用的 `Undo()` 对象是 `LevelMoveResultCollection`；它由 `PlaceDraggingElementAtTop` 的 `Slide.LevelStorage.MoveToTop(element)` 返回，只撤销层级移动。随后记录当前 `material.Location`，不把素材坐标恢复到初始位置。查看器因此在热点外保留释放坐标；拖动取消恢复抓取前位置，替换占用素材、TextMatch 错答及重新开始会清除对应自由坐标。
- `TextMatchActivityHotspotsMaker.Get` 使用 463×101 的幻灯片坐标热点：`x = container.x - 463 + RelativeOffset`，`y = container.y + (container.height - 101) / 2`。`RelativeOffset` 来自 `Activity/ActivitySetting/Resources/*/HotspotInfo/RelativeOffset`，按资源 `Type` 关联，缺省为 0；解析后保存到 `ActivityDefinition.hotspotOffsets`，原 XML 保留。
- 安装目录 `.packages/Activities/TextMatch/*.enas` 提供直接主题证据：基础模板 42、潜艇导弹 27、天空之城 56、群花丛簇 5。此偏移让连接轮廓适当重叠；不能用固定 16px 间距替代，也不能强制热点 x≥0。
- TextMatch 的 `CreateEnterAnimation` 对齐素材外接矩形右边缘与热点右边缘，并垂直居中；普通填空居中。移入动画 200ms，样条 `(0.3,0.1,0.8,0.2)`；TextMatch 错答退回使用 300ms。查看器已移植位置动画，替换/重置也平滑移动。悬停占用素材透明度为 0.5，空热点显示半透明预览。
- `AnswerTipAnimation` 在素材右下附近使用 300ms 的 2→1 缩放及 0→1 淡入；GapFilling 依次播放提示。查看器移植时序及缩放淡入，仍使用文字提示而非官方贴图。拖动或卸载取消关联动画并处理取消 Promise，不修改保存坐标。

以上为静态反编译及安装主题配置证据，未进行官方窗口运行对照。REA 原始证据 `ev_4a03bd967a9cadf32fd5564e11ea9b2ff8ddcabe348853c85771f475ed17e77f`；DLL SHA256 `236058a07a567c197b3736b7659ab8f269d940b703a2b0dbc15243a0e431ec68`。回归测试覆盖缩放拖放、自由位置恢复、主题偏移、右对齐、替换、正误提示及动画卸载取消；浏览器以 0.75 倍缩放验证自由释放和 56px 主题重叠。
