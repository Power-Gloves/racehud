import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './changelog.css'

interface Props {
  isOpen: boolean
  onClose: () => void
}

const images = import.meta.glob<string>('./history/*.{jpg,png}', {
  eager: true,
  query: '?url',
  import: 'default',
})
const dimensions: Record<string, [number, number]> = {
  '3.1.6': [378, 229],
  '3.1.5': [1342, 288],
  '3.1.4': [1342, 288],
  '3.1.3': [1920, 1080],
  '3.0.0': [1080, 810],
  '2.5.0': [1404, 389],
  '2.4.0': [1382, 318],
  '2.3.0': [900, 880],
  '2.2.0': [900, 666],
  '2.1.0': [360, 93],
  '2.0.0': [960, 540],
}
const releases = [
  {
    version: '3.1.6',
    date: '2026-12-26',
    title: '手机导出视频可重试保存',
    icon: '↓',
    items: [
      '工作台和三维对比导出视频时，如果手机浏览器没有让你选择保存位置，视频生成后请点「下载 MP4」。',
      '没看到下载任务？保留面板，可以再次下载、打开视频，或在支持文件分享的手机上选择「系统分享」，不用重新导出。',
      '确认文件已保存后再关闭面板。已选保存位置的浏览器仍直接写入文件。',
    ],
    shots: [{ src: images['./history/mobile-save.png'], label: '手机保存面板 · 模拟数据' }],
  },
  {
    version: '3.1.5',
    date: '2026-12-24',
    title: '赛熊熊 VBO 与 DJI 轻量视频',
    icon: '◇',
    items: [
      '支持导入赛熊熊导出的 VBO，读取 GPS 轨迹、速度和采样频率。记录日期按日志里的 UTC 时间识别。',
      '分享复盘时，可发送同一场的 DJI 原始 LRF 和 VBO，无需传输几 GB 的原片或修改文件后缀。',
      'DJI 视频按实际运动数据识别。已验证 Action 4 原片和 Action 5 Pro 的 LRF。',
      '视频保留有效运动数据时会尝试自动对齐。若提示信号不可靠，先核对场次，再解锁时间轴手动打点。',
    ],
    shots: [{ src: images['./history/sync.png'], label: '手动对齐示例 · 在两条轨道标记同一次过线（模拟数据）' }],
  },
  {
    version: '3.1.4',
    date: '2026-12-23',
    title: '双轨关键帧对齐',
    icon: '◇',
    items: [
      '点击「已锁定」解锁时间轴，在 GPS 和视频轨上分别标记同一次过线。拖动菱形靠近另一点即可吸附，也可以点「对齐两点」。',
      '确认画面和数据同步后点「完成对齐」。重新解锁可以微调，换素材时清除关键帧。',
      '起跑线调整移到右侧，微调时可同时查看视频和底部圈速。',
      '极简主题平滑 G 球的移动、外环和读数，减少抖动。',
    ],
    shots: [{ src: images['./history/sync.png'], label: '双轨打点与时间差 · 模拟数据' }],
  },
  {
    version: '3.1.3',
    date: '2026-12-22',
    title: '方程式主题与小地图进度',
    icon: '◩',
    items: [
      '工作台新增法拉利红、迈凯伦橙、梅赛德斯银、红牛蓝和蓝黄路肩，共 17 套主题。',
      '这五套主题的小地图会高亮本圈已跑路线，过线重置。未匹配赛道时，可根据完整 GPS 圈估算弯号和方向。',
      '三维复盘新增温州梦工厂，更新车模和车手，调快滚轮缩放。',
    ],
    shots: [{ src: images['./history/formula.jpg'], label: '四套方程式主题预览' }],
  },
  {
    version: '3.1.2',
    date: '2026-12-22',
    title: '赛道匹配与逐弯秒差',
    icon: '◩',
    items: [
      '赛道库新增顺德、沙井、从化、成都 67 号 A 布局和天津极速星辰，感谢 MyCarting 提供模型。',
      '导入含完整圈的 GPS 日志，系统按走线匹配新增赛道。自动标定仅对本次导入生效。',
      '未匹配三维赛道时，起点接近、方向相同且走线吻合的完整圈可以做二维对比。',
      '切换「累计秒差」和「分段秒差」。红色表示 B 慢，绿色表示 B 快。',
      '悬停曲线预览两圈用时，点击弯道编号或柱子放大该段，点「全圈」恢复。',
      '二维和视频对比可切换走线、速度和时间损失地图，选中弯道后可循环播放。',
    ],
    shots: [
      { src: images['./history/mycarting-library.png'], label: '共享赛道库' },
      { src: images['./history/gps-analysis.png'], label: 'GPS 二维对比' },
      { src: images['./history/gps-sectors.png'], label: '分段秒差' },
    ],
  },
  {
    version: '3.1.1',
    date: '2026-12-21',
    title: '视频提取 VBO 与逐弯对比',
    icon: '◩',
    items: [
      'GoPro 和 DJI 遥控器原片可直接读取有效的内嵌 GPS。',
      '点击素材卡上的「导出 VBO」，单独保存整段视频的定位数据。',
      '原片配回同一份 VBO，逐点核对后沿用原片时间。',
      '起跑线改为独立入口，可在地图上选点、放大和查看过线次数。',
      '支持沿走线微调 1 米或 0.1 米，应用后重新分圈。',
      '修复点击圈卡后偶尔跳回上一圈的问题。',
      '双圈视频下方新增分段复盘，逐弯、逐直道列出 A/B 用时和快慢。',
      '按差值排序，点选路段联动两路视频、走线和曲线。',
      '查看入弯、最低和出弯速度。未匹配到赛道时标明 GPS 估算。',
      '支持直接对比两份 GPS 日志，无视频时显示分段速度和 G 值。',
      '新增赤鸢四种布局与郑州超级马力，优化三维跟车和双车镜头。',
      '新增三套方向盘主题，统一 G 球方向，兼容 loopdata 格式 DLAP。',
      '优化手机选片，修复部分移动端导出 MP4 黑屏或丢失 GPS 的问题。',
    ],
    shots: [
      { src: images['./history/vbo.png'], label: '单独导出 VBO' },
      { src: images['./history/gate.png'], label: '地图调整起跑线' },
      { src: images['./history/video-sector.png'], label: '逐弯对比' },
    ],
  },
  {
    version: '3.1.0',
    date: '2026-12-18',
    title: '三维赛道与多车复盘',
    icon: '◩',
    items: [
      '视频和 GPS 共用入口，支持单独或一起导入。',
      '素材栏保持展开，显示缩略图、走线和最快圈。',
      '时间轴新增视频帧、过线标记和悬停读数。',
      '最快圈显示紫色 BEST，慢圈显示红色秒差。',
      '赛道库内置麦浪，支持导入、备份和复用本地赛道。',
      '仅用 GPS 即可回放，支持全景、俯视和跟车镜头。',
      '新增娱乐车、竞技车、车手配色和尾迹样式。',
      '双车支持独立视频与日志，可按时间或赛道位置同步。',
      '分段分析可按损失排序、循环回看和下载报告。',
      '比赛回放新增多车排名、跟车和疑似超车提示。',
      '三维对比可导出横屏、竖屏影片和关键帧运镜。',
      '工作台 MP4 默认嵌入 GPS，重新导入即可复盘。',
      '匹配原日志后可恢复成片的时间偏移。',
      '导出显示处理速度和预计剩余时间。',
      '改善部分 Windows 设备的长片解码卡顿。',
      '分享前可关闭 GPS，避免附带精确位置和时间。',
    ],
    shots: [
      {
        src: images['./history/duel.jpg'],
        label: '双车走线与秒差',
      },
      {
        src: images['./history/analysis.jpg'],
        label: '分段时间损失',
      },
      {
        src: images['./history/settings.jpg'],
        label: '车辆与尾迹',
      },
    ],
  },
  {
    version: '3.0.0',
    date: '2026-12-13',
    title: '赛道工作台',
    icon: '◩',
    caption: '九套 HUD 主题画廊',
    items: [
      '素材栏可收起，主题画廊支持大图选取。',
      '新增冰川蓝、夜航仪表、白线、计时墙和俱乐部。',
      '自动分圈以最快完整圈为参考，外置设备保留原始秒差。',
      '支持 VBO 文件起跑线，修复跨午夜计时。',
      '圈卡可直接选择导出，单圈先检查覆盖再加缓冲。',
      '旋转画面同步到成片，仪表保持正向。',
      '修复换片偏移残留、回拖圈榜消失和时间轴缩放定位。',
      '优化高分辨率画面合成和磁盘流式导出。',
    ],
  },
  {
    version: '2.5.0',
    date: '2026-10-03',
    title: '双圈速度与秒差分析',
    icon: '📈',
    caption: '同位置速度与秒差曲线',
    items: [
      '左侧显示走线，右侧对照 A、B 两圈速度与秒差。',
      '新增同位置分析，保留同时间回放。',
      '秒差按 B 减 A 计算，红色正值为 B 慢，绿色负值为 B 快。',
      '悬停查看读数，点击、拖动或用键盘同步定位两段视频。',
      '支持放大区段、恢复全圈和手机纵向布局。',
      '轨迹匹配偏差较大时提示改用距离比例估算。',
    ],
  },
  {
    version: '2.4.0',
    date: '2026-10-02',
    title: '双圈对比与冲线灯优化',
    icon: '🏁',
    caption: '两圈行车线叠加',
    items: [
      '从同一段视频选择两个完整圈，按冲线时刻同步播放。',
      '两路画面共用进度条，右侧默认静音。',
      '同一比例叠加走线，对照速度、圈时、里程和路程差。',
      '排除缺少冲线记录或视频覆盖不足的圈。',
      '缩小五盏红灯，降低不透明度并移到画面中上方。',
      '优化播放时的分圈计算，修复连续导入时偶发的数据丢失。',
    ],
  },
  {
    version: '2.3.0',
    date: '2026-09-29',
    title: '长片导出与简约主题',
    icon: '🎬',
    caption: '蓝白航线、薄荷留白与珊瑚刻线',
    items: [
      '编码结果分块写盘，减少长片及分段导出的内存占用。',
      '循环复用解码画布，降低显存分配压力。',
      '支持的浏览器先选保存位置，导出成功后提交文件。',
      '取消或失败时放弃未完成的写入。',
      '新增蓝白航线、薄荷留白和珊瑚刻线三套主题。',
    ],
  },
  { version: '2.2.0', date: '2026-09-11', caption: '六套新布局与保留主题' },
  { version: '2.1.0', date: '2026-06-08', caption: '单圈前后缓冲设置' },
  { version: '2.0.0', date: '2026-06-04', caption: 'DSK 仪表与赛道图' },
]

function Changes({ items }: { items: string[] }) {
  return (
    <ul className="release-items">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export default function ChangelogModal({ isOpen, onClose }: Props) {
  return isOpen
    ? createPortal(<History onClose={onClose} />, document.body)
    : null
}

function History({ onClose }: Pick<Props, 'onClose'>) {
  const dialog = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  function jump(i: number) {
    const panel = list.current!
    panel.scrollTop = (panel.children[i] as HTMLElement).offsetTop
    setActive(i)
  }
  const legacy: Record<string, React.ReactNode> = {
    '2.2.0': (
      <>
        <Section icon="🎨" title="v2.2.0 六种布局，六种风格" badge="历史">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <HighlightCard
              icon="01"
              title="极点转播 / 精密计时"
              desc="朱红转播记分牌与冷银中央仪表，突出实时速度和圈时。"
            />
            <HighlightCard
              icon="02"
              title="拉力路书 / 耐力工程"
              desc="琥珀纵向导航与底部工程数据带；数据带附带最近 8 秒速度曲线。"
            />
            <HighlightCard
              icon="03"
              title="轻量尾流 / 经典勒芒"
              desc="酸柠绿开放排版与奶油暗红复古表盘，适合不同视频氛围。"
            />
            <HighlightCard
              icon="04"
              title="保留极简与两个 DSK"
              desc="原版视觉保留；选择器增加布局缩略图，新主题字体随应用打包。"
            />
          </div>
          <Changes
            items={[
              'DJI 配外置 GPS，支持调整起跑线、自动分圈、按圈导出。',
              '单圈缓冲可显示五盏红灯，冲线时同时熄灭。',
              '新增每圈行车线长度与圈内已行驶距离。',
              '修复低速漏分圈、尾段误入最快圈和切换文件时的数据覆盖。',
            ]}
          />
        </Section>
      </>
    ),
    '2.1.0': (
      <>
        {/* 以下为旧版历史记录 */}
        <Section icon="🎬" title="v2.1.0 导出修复与优化" badge="历史">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <HighlightCard
              icon="✅"
              title="修复音视频同步"
              desc="解决系统播放器/剪映无法正常播放的问题，时间轴长度现在准确"
            />
            <HighlightCard
              icon="⏱️"
              title="自定义缓冲时间"
              desc="单圈导出支持自定义前置/后置缓冲秒数，默认前后各5秒"
            />
            <HighlightCard
              icon="🎨"
              title="DSK专属（无圈速版）"
              desc="新增纯净版主题，去掉弯道速度标签，适合视频分享"
            />
            <HighlightCard
              icon="🔧"
              title="布局精细调整"
              desc="左下角组件位置、速度数字、R值标签等多处细节优化"
            />
          </div>
        </Section>
      </>
    ),
    '2.0.0': (
      <>
        {/* DSK专属主题 */}
        <Section icon="🎨" title="v2.0.0 DSK专属主题">
          <Feature>
            <FeatureTitle>左下角速度表</FeatureTitle>
            <ul className="text-sm text-slate-300 space-y-1 ml-4">
              <li>• 8点钟到2点钟弧形设计，渐变配色（绿→黄→红）</li>
              <li>• 速度数字固定位置右对齐，避免跳动</li>
            </ul>
          </Feature>

          <Feature>
            <FeatureTitle>G力球系统</FeatureTitle>
            <ul className="text-sm text-slate-300 space-y-1 ml-4">
              <li>• 三层同心圆显示G力范围</li>
              <li>• 四色极值痕迹：粉色左转/蓝色右转/绿色加速/红色刹车</li>
              <li>• 底部R-值实时显示</li>
            </ul>
          </Feature>

          <Feature>
            <FeatureTitle>右上角圈速列表</FeatureTitle>
            <ul className="text-sm text-slate-300 space-y-1 ml-4">
              <li>• 实时秒差胶囊：横向水平仪设计</li>
              <li>• 显示最近5圈，紫色最快圈/绿色当前圈</li>
              <li>• 平滑滚动动画</li>
            </ul>
          </Feature>

          <Feature>
            <FeatureTitle>智能弯道标签</FeatureTitle>
            <ul className="text-sm text-slate-300 space-y-1 ml-4">
              <li>• 自动检测刹车弯</li>
              <li>• 记录入弯前最高速度和弯中最低速度</li>
              <li>• 出弯后闪烁提示，3秒后渐隐</li>
            </ul>
          </Feature>
        </Section>

        {/* Timeline可视化导出 */}
        <Section
          icon="🎬"
          title="Timeline可视化导出"
          badge="HOT"
          badgeColor="bg-red-500"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <HighlightCard
              icon="🎯"
              title="Product Tour引导"
              desc="首次使用时自动显示操作指引"
            />
            <HighlightCard
              icon="🟠"
              title="聚光灯高亮"
              desc="时间轴圈数区域高亮提示"
            />
            <HighlightCard
              icon="📊"
              title="视频轨道范围框"
              desc="直观显示导出片段"
            />
            <HighlightCard
              icon="⏱️"
              title="智能缓冲"
              desc="自动添加前3秒+后2秒"
            />
          </div>
        </Section>

        {/* 所见即所得 */}
        <Section icon="✨" title="所见即所得导出">
          <div className="p-4 bg-gradient-to-r from-emerald-500/10 to-cyan-500/10 border border-emerald-500/30 rounded-lg">
            <div className="flex items-center gap-3 mb-2">
              <span className="text-3xl">🎯</span>
              <div className="font-semibold text-emerald-300 text-lg">
                预览与导出统一布局
              </div>
            </div>
            <p className="text-sm text-slate-300">
              修复 720p、1080p、2K 和 4K 导出时的仪表缩放和间距。
              所有HUD组件的布局、字体大小、间距都将完美保持，就像预览时看到的那样！
            </p>
          </div>
        </Section>

        {/* 其他改进 */}
        <Section icon="🛠️" title="其他改进">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <FixItem>✅ 修复导出不同分辨率时HUD布局变形</FixItem>
            <FixItem>✅ 修复秒差胶囊显示为直线而非圆角</FixItem>
            <FixItem>✅ 修复最快圈秒差显示为0的问题</FixItem>
            <FixItem>✅ 修复G力球方向错误</FixItem>
            <FixItem>✅ 修复弯道检测不稳定</FixItem>
            <FixItem>✅ 优化UI布局和交互</FixItem>
          </div>
        </Section>
      </>
    ),
  }
  return (
    <dialog
      ref={dialog}
      aria-label="版本更新记录"
      className="release-modal"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="release-frame">
        {/* 头部 */}
        <div className="shrink-0 bg-gradient-to-r from-[#223858] to-[#1d2534] px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" fill="white" />
              </svg>
            </div>
            <div>
              <h2 className="text-lg sm:text-2xl font-bold text-white">
                RaceHUD v{releases[0].version}
              </h2>
              <p className="text-sm text-orange-100">
                素材管理 · 时间轴 · 赛道复盘
              </p>
            </div>
          </div>
          <button
            aria-label="关闭更新说明"
            onClick={onClose}
            className="w-9 h-9 bg-white/20 hover:bg-white/30 rounded-full flex items-center justify-center transition text-white font-bold text-xl"
          >
            ✕
          </button>
        </div>

        <nav className="release-nav" aria-label="版本时间线">
          {releases.map(({ version }, i) => (
            <button
              key={version}
              aria-current={active === i ? 'location' : undefined}
              onClick={() => jump(i)}
            >
              v{version}
            </button>
          ))}
        </nav>
        <div
          className="release-list"
          ref={list}
          onScroll={(e) => {
            const el = e.currentTarget
            const index =
              Array.from(el.children).filter(
                (s) => (s as HTMLElement).offsetTop <= el.scrollTop + 32,
              ).length - 1
            setActive(
              el.scrollTop + el.clientHeight >= el.scrollHeight - 1
                ? releases.length - 1
                : Math.max(0, index),
            )
          }}
        >
          {releases.map(
            ({ version, date, title, icon, items, caption, shots }, i) => (
              <article key={version}>
                <time dateTime={date}>{date.replace(/-/g, '.')}</time>
                {items ? (
                  <Section
                    icon={icon!}
                    title={'v' + version + ' ' + title}
                    badge={!i ? 'NEW' : i > 1 ? '历史' : undefined}
                    badgeColor={i ? undefined : 'bg-blue-500'}
                  >
                    <Changes items={items} />
                  </Section>
                ) : (
                  legacy[version]
                )}
                <div
                  className="release-shots"
                  data-wide={version === '2.4.0' || version === '2.5.0'}
                >
                  {(
                    shots ?? [
                      {
                        src: images[
                          './history/' +
                            version.split('.').slice(0, 2).join('') +
                            '.jpg'
                        ],
                        label: caption,
                      },
                    ]
                  ).map(({ src, label }) => (
                    <a
                      key={src}
                      href={src}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="在新标签页查看大图"
                    >
                      <img
                        src={src}
                        width={dimensions[version]?.[0] ?? 1440}
                        height={dimensions[version]?.[1] ?? 900}
                        loading="lazy"
                        alt={label}
                      />
                      <span>{label}</span>
                    </a>
                  ))}
                </div>
                {(version === '3.1.0' || version === '3.1.1' || !i) && (
                  <a
                    className="inline-block mt-3 text-blue-300 hover:underline"
                    href={!i
                      ? 'https://github.com/Power-Gloves/racehud/releases/download/v3.1.0/demo.vbo'
                      : 'https://github.com/Power-Gloves/racehud/releases/tag/v' + version}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {i ? '查看图文教程与示例日志 ↗' : '下载麦浪模拟日志 ↓'}
                  </a>
                )}
                {!i && (
                  <a
                    className="inline-block mt-3 ml-4 text-blue-300 hover:underline"
                    href="./karts/credits.txt"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    车模与授权 ↗
                  </a>
                )}
              </article>
            ),
          )}
        </div>
        {/* 底部 */}
        <div className="shrink-0 bg-[#1a1a1a] border-t border-[#303030] px-6 py-4 flex items-center justify-between">
          <div className="text-sm text-slate-400">历史配图由旧版代码重现</div>
          <button
            onClick={onClose}
            className="shrink-0 px-6 py-2 bg-blue-500 hover:bg-blue-400 text-white font-semibold rounded-lg transition"
          >
            开始使用
          </button>
        </div>
      </div>
    </dialog>
  )
}

function Section({
  icon,
  title,
  badge,
  badgeColor = 'bg-orange-500',
  children,
}: {
  icon: string
  title: string
  badge?: string
  badgeColor?: string
  children: React.ReactNode
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="text-2xl">{icon}</span>
        <h3 className="text-xl font-bold text-white">{title}</h3>
        {badge && (
          <span
            className={`${badgeColor} text-white text-xs font-bold px-2 py-0.5 rounded-full`}
          >
            {badge}
          </span>
        )}
      </div>
      <div className="space-y-3">{children}</div>
    </div>
  )
}

function Feature({ children }: { children: React.ReactNode }) {
  return (
    <div className="pl-4 border-l-2 border-orange-500/30 space-y-2">
      {children}
    </div>
  )
}

function FeatureTitle({ children }: { children: React.ReactNode }) {
  return <div className="font-semibold text-orange-300">{children}</div>
}

function HighlightCard({
  icon,
  title,
  desc,
}: {
  icon: string
  title: string
  desc: string
}) {
  return (
    <div className="p-3 bg-[#252525] rounded-lg border border-[#404040] hover:border-orange-500/50 transition">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-xl">{icon}</span>
        <div className="font-semibold text-white text-sm">{title}</div>
      </div>
      <div className="text-xs text-slate-400">{desc}</div>
    </div>
  )
}

function FixItem({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-sm text-slate-300 flex items-start gap-2">
      {children}
    </div>
  )
}
