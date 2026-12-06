# 选择题和判断题保存格式与支持边界

静态检查对象包括 EasiNote 5.2.4.10148 的 `Main/EasiNote.Activity.dll`（SHA-256 `236058a07a567c197b3736b7659ab8f269d940b703a2b0dbc15243a0e431ec68`，MVID `6e78932a-5af0-4ab4-a10c-c17e6aa7c52c`）与 EasiNote 5.2.4.11451 的同一程序集（SHA-256 `c3a70db5bd9b57ca416003f8a0c0ace6b29e7294c1c2ec701542dae1fe90cc88`，MVID `26379ce8-ea02-4be7-8424-b85d7a43a56c`）。REA 元数据证据：`ev_55dec193baf3f810e29cdc666a0b4afcead969a3c578303cd40fd40b420ce59e`，摘要视图 `ev_727b3165e691a4eae1f4618bf10f8e7fe5c8ff73d07e57d3b7466a56e159cf31`。字段与运行规则来自针对具体类型的 ilspycmd 静态反编译及 11451 的 BAML/Style 资源；未执行官方程序，元数据证据本身不代表行为验证。

| 玩法 | 配置契约 | 列表 | 条目及字段 |
| --- | --- | --- | --- |
| Choice | ChoiceActivityConfig | ChoiceQuestions | ChoiceQuestion: Title、OptionItems；OptionItem: Option、Answer |
| Judge | JudgeConfig | JudgeItems | JudgeItem: Text、Contents、Answer |
| GroupCompetition | GroupCompetitionConfig | Items | GroupCompetitionItem: Id、Text、IsCorrect |

`ChoiceQuestion.Title` 与 `OptionItem.Option` 是 `RichTextSaveInfo`，`Answer` 是 bool。题目与选项没有保存 ID；解析器生成的局部 ID 仅用于答题选择，不能与课件资源关联。Choice 配置还保存 Theme、Interval。

`JudgeItemInfo.Answer` 是 nullable bool，空值不能视为 false；`Contents` 是嵌入的 ElementSaveInfo 列表。Id 属性没有 SaveInfoMember 标注。Judge 配置还保存 Theme、Interval。

`Cvte.Windows.TextEditorPlus.dll` 中的 `RichTextSaveInfo` 契约为 RichText，纯文字成员为 Text，Paragraphs 属性保存为 TextLines；段落契约为 TextLine，TextRuns 列表中为 TextRun，其文字字段为 Text。JSON 兼容层读取 CLR 的 Paragraphs 属性以及 TextLines 保存名称，纯文字显示不保留字形样式、链接、数学公式或媒体效果。

`GroupCompetitionHelper.CreateActivityGroupCompetitionInfo` 按条目的 Id 查找 slide.Elements 中的 ActivityElement，找不到即抛错；不是任意文本题。分组竞争使用单独的解析器与运行时，详见 [分组竞争](./activity-competition-support.md)，不能通过题目解析器改编为判断题。

`parseQuestionConfig(key, config)` 返回 `{ questions, judge?, choice?, diagnostics }`，支持类型化 XML 和 Config 中的旧 JSON。任何题目无效时返回空列表和诊断；拒绝缺失或非布尔答案、空题目、选择题没有正确选项、重复 XML 字段、未知列表条目。Judge XML 的 Contents 采用下述元素解析规则；旧 JSON 非空 Contents 仍关闭交互，不推测 CLR 对象或元素引用。

## 选择题双人竞赛运行规则（5.2.4.11451）

官方 Choice 不是单人逐题作答，而是**两名玩家同屏竞赛**。`ChoiceActivityGameFlowController` 为每题创建一块 `ChoiceQuestionAnswerArea`，双方各自持有 A–D 选项和提交键；会话与分数只存在于播放状态，不写回保存 XML。

- 开始页：半透明黑色遮罩 + 788×488 卡片（顶部 296）；主题 64px Bold `#8C5233`，题数提示 30px，每题时间 36px；Play 按钮 276×286（顶部 818，底部会被 1080 画布裁掉约 24px）。
- 点击开始后播放 Ready-Go：宽 1920、高 196 的上下 Heidi 横幅，0.3s 展开；0.6s 显示 Ready（470×114），1.2s 显示 Go（236×141），2.1s 显示题号文字，3.0s 淡出，3.3–3.6s 收起，总时长约 3.6s；同时播放 `ReadyGo`，1.8s 后循环 `BackgroundMusic`。
- 每题计时为 `Interval` 毫秒（缺失时 15000）。计时器显示 `Ceiling(剩余秒数)s`，48px Bold `#8C5233`；剩余 ≤3 秒变 `#FB6621` 并脉动，`QuestionCountingDown` 每秒响一次，到零播放 `QuestionCountDownEnd`。判断题在 Ready-Go 后与每题反馈后先运动画 2 秒题号提示，再启动该 `Interval` 计时。
- 单选点击即提交；多选点击只切换选中状态，需按提交键。判分要求选中集合与正确集合完全一致。
- 任一方答对立即结束本题：该玩家 +100、连击 +1，另一方记为未答并禁止继续作答。双方都提交且都答错才结束本题；计时结束则双方记未答。每题最高 100，`MaxScore = 题目数 × 100`。
- 反馈横幅按“结果 → 正确答案/加分数 → 下一题提示”分段播放；`FinishCheer`/`ActivityFinish` 在活动结束时播放。Choice 事件到音频文件的映射见下文“活动音频”。
- 结束页用 `BackgroundResources[1]` 背景 + 40% 黑遮罩，两张 552×816 排名卡（水平 margin 90）：卡背景 552×602（顶部 214），胜者特效 421×421，`winhead`/`tiehead` 头部装饰，头图 152×152（顶部 270），分数 40px（顶部 428），结果 40px/opacity 0.7（顶部 488），答对/答错统计 48px（顶部 584），查看答案/重置按钮 130×130（顶部 860）。
- 查看答案页使用 `bg_window_answer.png` / `bg_window_answer_details.png`（1338×971）面板；题目详情里的玩家小头像来自 `Play1Resources[1]` / `Play2Resources[1]`，右侧返回/重置按钮 120×120。
- 暂停、窗口失焦或隐藏时保留当前阶段（Ready-Go 或答题中），恢复后回到原阶段而不是直接开始答题；重置清空分数与作答。

### 选择题界面几何（官方 BAML）

- 头部 `ChoiceActivityDisplayHeader` 为 1920×1080 网格，列宽 80/80/30/182/*/182/30/80/80，行高 35/120/84。左头像在列 1、左分数板列 3、进度条列 4、右分数板列 5、右头像列 7；头像使用 `Play1HeadLarge`/`Play2HeadLarge`。
- 进度条容器 1125×38、圆角 19、顶部行内 `Margin="0 0 0 9"`；两段各 558×32。轨道 `#E1F2FA→#B8CED9→#C4CFDA`；左玩家从右向左填充红橙 `#E61728→#FF3826→#FFAA00`，右玩家从左向右填充蓝 `#18CEF2→#1861F3→#174BE6`，并叠加高光渐变。
- 分数板背景 `scoreboardbackground.png`（294×120，按 182 宽缩放），分数文字 36px Bold `#FBFFEE`。
- 题面板 1400×560、距顶 306；题目区高 300、左右 margin 60、顶部 margin 140；选项区 1280×192 按 2×2 排列。题文与选项 40px Normal 黑色，题号前缀 `1、`，选项前缀 `A、`；多选题首行缩进 14 个空格并在左上角显示绿色“多选题”标记；结算后正确选项变 `#00C881`。
- 左右 `ChoiceOptionsControl` 各 960×214：A–D 按钮 120×120，提交按钮 200×120；左侧选项栈左对齐、提交键在左（50/30 边距、底部 80），右侧镜像。

### 选择题资源

`ChoiceResourcesExtension` 按索引保存资源：`Play1Resources[0]/Play2Resources[0]` 为头部与排行使用的大头像，`[1]` 为查看答案详情使用的小头像；`BackgroundResources[0]` 为开始页背景，`[1]` 为结束页背景。资源值仍是 `id://` 资源 ID，经课件 `Reference.xml` 映射为图片，不能当作外部 URL。

## 活动音频

`5.2.4.11451` 的活动音频配置位于安装目录 `Activities/Audios/ActivityAudios.config`。播放器只在活动定义 `IsPlayAudio=true` 时播放；资源复制到 `public/activity-audio/`，保留官方相对路径。Choice 的关键映射：

| 事件 | 文件 |
| --- | --- |
| Reset | `click.mp3` |
| Button | `Button.mp3` |
| ReadyGo | `ReadyGo.mp3` |
| AnswerButtonClick | `get_in.mp3`（官方该键绑定事件 DragIn） |
| ClickWrong | `Choice/click_wrong.mp3` |
| ClickCorrect | `Choice/click_correct.mp3` |
| BackgroundMusic | `Choice/bgm.mp3` |
| FinishCheer / AuditoriumBackground | `Choice/finish_cheer.mp3` |
| ActivityFinish | `Judge/ActivityFinish.mp3` |
| QuestionCountingDown | `Judge/QuestionCountingDown.mp3` |
| QuestionCountDownEnd | `Judge/QuestionCountDownEnd.mp3` |
| ScorePlus | `right.mp3` |

## 判断对错运行规则


对照 `5.2.4.11451` 的 `JudgeGameController`、`JudgeAnswerPanel`、`JudgeHudControl`、
`JudgeProgressControl`、`JudgeRunwayControl`、`JudgeActivityStartControl`、
`JudgeReadyGoTimeoutControl`、`JudgeActivityFinishControl` 反编译 C# 与 BAML→XAML，并用真实
B06「课堂活动基准」第 3 页（`Slide_2`，活动 `54CB4A17088244E29DDC6225AF1EC352`，6 题、7000ms）
核对资源与几何。

- `JudgeConfig.Theme` 是题目标题；`Interval` 为每题毫秒数，正数时启用，保存值无效时关闭交互。
  缺失时使用 7000ms；该值来自 `ActivityGeneratedEntityHelper` 的判断活动生成默认值。
- HUD 固定两块独立答题板，中央赛道。原始 ActivityItem 在交互播放时隐藏，选择模式恢复。
  判断活动不再进入 Choice 的“提交/下一题”组件。
- 先洗牌全部题目，再按玩家索引取模分成两组；各自题序先本组再另一组，因此两人都回答全部题目。
- 正确/错误按钮是单选，倒计时内可更改；未选择保持 null，与明确选择 false 区分。
  `TimeOut` 同步调用两块面板的 `ConfirmAnswer()` 并锁定计时；选择按钮不立即判分。
- 正确每题 +1，错误与未答均不加分；两者分别记录，未答也计入错误数。多题活动最后一题魔法模式 +2，
  单题保持 +1。所有反馈结束后自动换题，末题完成后按分数显示胜负或平局。
- `Contents.FirstOrDefault()?.ToElement()` 优先于 Text。网页 XML 复用 `parseSlideElements` 解析第一项，
  支持现有文字、图片、图形、组合等渲染器；组合保留相对位置并等比适配到答题板。未知类型、
  元素解析诊断、无效尺寸均关闭活动，避免以 Text 静默替换嵌入题目。附加列表项与官方一样不展示。
  图片资源继续通过课件 resourceMap 解析，不外部下载。
- 游戏、题序、当前选择、分数、超时次数与倒计时保存在 WeakMap；暂停、失焦、隐藏、离页或播放选择模式
  冻结时间，重新挂载后可继续，重置回到开始页并重新洗牌。

放映态按官方 HUD 实现，不再绘制旧的简化面板：

- HUD 1920×1080，列宽 500/10/30/840/30/10/500；中央 920 宽赛道，左右各 540 宽答题板。
  原始 `ActivityItem` 在放映时隐藏。
- `JudgeAnswerPanel` 行高 212/*/400，使用 `TopicBoardResources` 的上/中/下三张背景；
  顶部白色圆 110×110（margin top 26），计时数字 64px Bold `#EDAE36`；题文 460 宽、48px Bold
  白色；答对/答错按钮 182×182、水平边距 42、底部边距 120；结果边框
  `judgerightborder.png`/`judgewrongborder.png` 为 540×1080 黄/红闪烁。
- `JudgeProgressControl`：`judgeprogressbackground.png` 286×76、48px Bold 白色 `1 / N`、
  暂停按钮 60×64；每题开头 456×166 `progresscontrol/background.png` + 72px Bold `#FFCE38`
  题号提示，末题改用 `magictip.png`。
- `JudgePlayerControl`：角色 200×240，垂直位置由 `JudgePlayerMovingController` 控制：每答对
  向下移动 40×步数（末题魔法模式为 2，超过 +300 停止），答错/超时向上回退 40×步数（最低 -380）；
  跑动/胜利/失败/攻击帧循环（120ms，攻击 220ms），受击冻结/雷击/压扁循环；选择状态
  `choosecorrect*`/`choosewrong*` 166×90，结算状态 `answercorrect*`/`answerwrong*`/`timeout*`
  118×106。
- `RunWayResources` 为起点/普通/终点三张 920×360 跑道，网页以 4 秒一轮的连续滚动近似
  `GridRunway` 6×360 的循环。
- 开始页 50% 黑遮罩 + 788×488 `playbackground.png` 卡片，主题 64px Bold `#8C5233`、每题时间
  36px；Ready-Go 使用 840×246 的 3/2/1 缩放、G/O 合拢与爆炸帧；结束页为
  `finishcontrolbackground.jpg` + 40% 黑遮罩、552×816 排行卡、胜者 `winspecialeffects.png`
  + `winhead.png`、平局 `tiehead.png`，底部查看答案/重置按钮 130×130。
- 观看答案页使用 `finishcontrol/answerpanelbackground.png` 1344×978 面板、1278×640 题目列表、
  “题目 / 玩家作答”页签和右侧返回/重置 120×120；玩家作答行按官方 280 列展示两张 98px 头像。
- 角色素材解析自 `JudgeRoleSaveInfo`（head/run/win/lost/attack/BeAttacked）与
  `JudgeResourcesExtension`（RunWay/TopicBoard）；角色名取 `ActivityItem` 富文本。资源 ID 经
  课件 `Reference.xml` 映射，不外部下载。
- 音效使用官方 `JudgeActivityAudioKeys`：`BackgroundMusic`、`ReadyGo`、`ComeOnFight`、
  `QuestionCountingDown`、`QuestionCountDownEnd`、`AnswerButtonClick`、`WinnerAttack`、
  `LoserComeBack`、`LightingAttack/Hit`、`FrozenAttack/Hit`、`HammerAttack/Hit`、`Amazing`、
  `MagicQuestionShow`、`Fireworks`、`ActivityFinish`。所有音效仍受 `IsPlayAudio` 开关控制。

网页状态机时间线为 Ready-Go 3000ms、题号/魔法提示 2000ms、答题 `Interval`、反馈 2000ms，
末题反馈后再播放 2 秒冲线过场（`StoryboardCutFinishLine` 的 `finishline0/1/2` 每 100ms 循环），
随后进入结算页；官方 Ready-Go 后与每题反馈后都先播放 2 秒 `StoryboardIndexTip`
（0→1→0 缩放并上移 700），计时器在提示结束后才启动，攻击按 `ActivityAttackType` 枚举顺序循环
`Freeze → Thunder → Press`。攻击/受击已按 `JudgePlayerControl.xaml` 的
`StoryboardLightingAttack/Hit`、`StoryboardHammerAttack/Hit`、`StoryboardFrozenAttack/Hit`
播放逐帧位图：冻结冰爆、雷球上飞与闪电柱下劈、锤子飞升与砸落烟雾，
帧间隔、位移缓动与元素偏移取自 11451；有失败者时攻击与受击都延迟 1s 与角色攻击状态对齐。
角色 fly out/in 的离场/回场曲线仍是近似。
自动测试覆盖 XML 嵌入题目、False/缺失答案、计时校验、双人题序、可改选、超时、末题双倍、单题得分、
暂停、画布挂载、选择模式、离页恢复、结果和重置。选择题另有状态机与 UI 测试，覆盖 Ready-Go、
单选即提交、多选提交、双方答错、超时、最后一题结束、暂停/恢复、结束页、查看答案与重置。
