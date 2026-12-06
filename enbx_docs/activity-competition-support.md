# 分组竞争保存与运行契约

检查对象为 EasiNote 5.2.4.10148 的 `Main/EasiNote.Activity.dll`，SHA-256
`236058a07a567c197b3736b7659ab8f269d940b703a2b0dbc15243a0e431ec68`。
REA 静态证据 `ev_5a628d49f4d257013e6cec75855094ce96fc23b8b41ee9643a6cdf1259d39d9b`
覆盖 `GroupCompetitionHelper`、素材控件及配置项，结合定向 ILSpy 反编译读取规则。
没有执行官方窗口，不表示已经验证视觉一致。

`Key=GroupCompetition` 的配置为 `GroupCompetitionConfig`，包含 `InteractiveTheme`、
`Difficulty` 和 `Items/GroupCompetitionItem`。每项为 `Id`、`Text`、`IsCorrect`；
必须按 Id 找到同活动的真实 ActivityItem。描述文字不能用来替代缺失素材。
解析支持 XML 与保存字段名的 JSON，答案只接受显式布尔值，重复/缺失 ID、未知难度
或无法关联元素均关闭交互并保留诊断。

| 难度 | 枚举 | 下落时间 | 产生间隔 |
| --- | --- | --- | --- |
| Low | 0 | 11000ms | 2750ms |
| Medium | 1 | 9000ms | 2250ms |
| High | 2 | 7000ms | 1750ms |

支持 2 或 4 组，每组独立随机排列全部素材，在本组两列交替下落。点击正确素材 +10，
错误 -5，最低 0 分；双倍素材分别 +20/-10。连续第 3 次及后续答对，每次额外 +2；
错误清空连击。正确/错误双倍素材数量分别是各自数量的 20%/10% 四舍五入，
同类序列每 5 项标记一个，超出范围取最后一项，与官方 TagDoubleScoreSign 一致。
漏点的素材落出后不加扣分，不重置连击；重复点击、尚未下落或已落出的素材无效。

会话记录各组分数、最大连击、正确/错误次数、已经点击的素材及已用时间，按定义对象
放入 WeakMap；原始定义和 XML 不修改。暂停、切到播放选择、失焦、隐藏或卸载页面
均停止推进时间，重新进入可手动继续。结束后展示各组结果，重新开始重新随机排列。

分组区域直接位于幻灯片坐标层，随画布缩放，使用保存背景与素材，隐藏原始静止素材以免重复；
进入页面在画布内选择组数/难度并开始，无独立窗口。下落曲线与起点属于网页布局实现；时间和
分值按静态官方规则移植。没有真实竞争课件样本，当前通过构造配置、计分/时序单测
及页面生命周期交互测试验证。

## 官方界面结构对照

本轮 REA 成员证据 `ev_14014f910a99751c6310a36293acf688f20ac14e4c272811eddfdaee3e747dc9`
覆盖 Factory、HeaderControl、PlayControl、HudControl；结合 ILSpy 导出的 BAML→XAML
以及安装目录 `.packages/Activities/GroupCompetition/*.enas` 静态检查。没有执行官方窗口。

- 开始控件：`GroupCompetitionControlPlayControl.xaml` 使用 50% 黑色画布遮罩、794 宽官方
  `playbackgroundup/down.png` 卡片，顶部题目 64 字号、活动时长 30 字号、星级难度
  `difficultytype_select/unselect.png`、`peopleunselected/selected.png` 参与人数与 `play.png` 圆形播放按钮；
  入场按官方 450ms 三段落下/回弹。题目来自 `InteractiveTheme`，现解析为 `competition.title`，
  XML/JSON 均支持，不存在则显示“分组竞争”。
- 头部：`GroupCompetitionControlHeaderControl.xaml` 的设计最小宽度 1920，高 212，左右各 294×120
  官方 `scoreboardbackground.png` 计分牌；中部 `groupcompetition_title.png` 734×212 横幅，
  题目居上（`StringLengthToIntConverter` 的字号 64/48/40/32），`mm:ss` 计时与 `pause.png` 暂停居下。
- 区域：行为控制器两组在画布中点分隔并创建一个头部；四组在 1/4、3/4 处分隔，左右各创建一个头部。
  查看器使用两套 1920 双人设计区域并排缩放，所有区域仍在幻灯片坐标层，不修改原背景；
  中间分隔线使用官方 `partingline.png`。
- 暂停：50% 遮罩、官方 `pausebackground.png` 788×488 面板和继续/重置两个官方圆形按钮。
- 结果：官方 `resultbackground.png` 794×488 结果牌并排、`victory.png`/`drew.png` 胜负平局、
  `victoryspecialeffects.png` 旋转粒子、`score.png` 分数和官方统计文案，以及查看答案/重置入口。
- 查看答案：官方 `answersbackground.png` 1344×929 面板、`answersitem.png` 600×98 行、答对/答错图标，
  支持“题目答案/作答结果”两个官方标签页；右侧为官方返回/重置按钮。
- 素材：在各组两列中按 `GroupCompetitionHelper.CalculateDropLocation` 的几何下落：偶数素材中心
  在区域 0.367 处、奇数在 0.75 处，从上边界外 240 线性落到底边；四人模式整对场地按 2 倍设计
  尺寸排版后缩到半屏，和官方两套双屏一致。双倍标记使用官方 `doublescore.png`（右边距 60、
  上边距 -60、90×76）。
- 命中反馈按 `GroupCompetitionControlMaterialControl.xaml` 实现：答对先播放 `iscorrect0-3`
  （60/60/60/120ms）爆点，再从素材中心上浮 200 并淡出 `+ 10`（双倍叠两层 `+ 10`）；
  答错素材抖动上移 50 后落到底边，再从原位浮出 `-5`（双倍叠两层 `-5`）。错误同时按
  `GroupCompetitionControlWrongRedControl` 在上下各显示 288 高 `wrongred.png`，下侧旋转 180°，
  0.2s 淡入、保持 0.3s、0.2s 淡出。
- 连击：达到 3 后每次答对都按 `GroupCompetitionControlMultipleCombosControl` 弹出一条
  368×56 `multiplecombos.png` + `combosN.png` 数字，偶数玩家贴区域左侧、奇数玩家贴右侧，
  上边距 100；0.2s 展开、保持 0.3s、0.2s 收起。开局倒数不推进活动时间、禁止计分。
- 倒数：官方 `ActivityReadyGoTimeoutControl.xaml`——`heidileft/right.png` 横条展开，`ready.png`
  再切 `go.png`，约 2.1s 后收起，对应查看器的 3s 倒数窗口。

官方位图已从 11451 安装包 `UI_/ActivityResource/GroupCompetition` 复制到
`public/activity-ui/competition/`，通用图（计分牌、暂停、播放、结果、标签页等）在
`public/activity-ui/general/`。音效沿用官方 `ActivityAudios.config` 的 GroupCompetition 映射
（`ReadyGo`、`GameBack`、`CheckAnswer_True/Wrong`、`Victory` 等）。

剩余差异：错误素材的红色位图由 CSS 滤镜近似；暂停时会冻结命中、红条、连击、扣分动画
及其卸载计时；四组模式在单个画布内按官方 2 倍设计尺寸并排缩放，不是真正的双屏扩展投影；
结果页与胜利粒子仍为网页近似。自动测试覆盖两/四组头部数量、星级设置、
倒数不扣时/暂停、计分去重、恢复、重置、结果页，以及答对爆点、连击条与答错红条。
