import { forwardRef, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MAX_PERSONAL_STATS, PlayerData, countryFlags } from "@/types/player";
import { EventName, isMajorEvent, splitMajorSuffix } from "./MajorMark";

interface PlayerCardProps {
  data: PlayerData;
}


const figmaAssetsBase = "/CodeBubbyAssets/103_2";

type StatPreset = {
  average: number;
  percent?: boolean;
  signed?: boolean;
  highlight?: boolean;
};

// 已知 HLTV 指标沿用原有平均值基准和显示格式；其他指标按自定义数据显示。
const PERSONAL_STAT_PRESETS: Record<string, StatPreset> = {
  KPR: { average: 0.71 },
  SURVIVING: { average: 28.8, percent: true },
  ADR: { average: 80 },
  MULTIKILLS: { average: 16, percent: true },
  KAST: { average: 58.1, percent: true },
  ROUNDSWING: { average: 0.64, percent: true, signed: true },
  RATING: { average: 0.95, highlight: true },
};

function normalizeStatName(name: string): string {
  return name.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function toLines(values: string[], maxLines: number): string[] {
  return values.slice(0, Math.max(0, maxLines));
}

// 显著成就列：最高的一列会放 4 个赛事。列宽 146px、可用高度约 81px，
// 从 14px 起逐级缩小到能完整放下（含长赛事名折行），既保证 4 条清晰可读又不溢出面板。
const ACH_COLUMN_WIDTH = 146;
const ACH_COLUMN_MAX_FONT = 14;
const ACH_COLUMN_MIN_FONT = 8.5;
const ACH_COLUMN_LINE_HEIGHT = 1.25;

function AchievementColumn({
  events,
  majorEvents,
  left,
  top,
  maxHeight,
  fontsVersion,
  color,
}: {
  events: string[];
  majorEvents?: (boolean | null | undefined)[];
  left: number;
  top: number;
  maxHeight: number;
  fontsVersion: number;
  color: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fontSize, setFontSize] = useState(ACH_COLUMN_MAX_FONT);
  const contentKey = `${events.join("\u0001")}|${(majorEvents ?? []).join(",")}`;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // 逐级试字号时同步缩放 Major 字标：字标 SVG 的宽高是固定 px 属性，不会随父级 font-size
    // 变化，若不手动更新，试算高度会偏小，字体提交后字标变大导致折行增多、溢出面板。
    const majorMarks = Array.from(el.querySelectorAll<SVGSVGElement>('svg[aria-label="Major"]'));
    const applySize = (size: number) => {
      el.style.fontSize = `${size}px`;
      const markHeight = Math.round(size * 1.09 * 10) / 10;
      const markWidth = (markHeight * 68) / 24;
      for (const mark of majorMarks) {
        mark.setAttribute("height", String(markHeight));
        mark.setAttribute("width", String(markWidth));
      }
    };
    let size = ACH_COLUMN_MAX_FONT;
    applySize(size);
    while (
      size > ACH_COLUMN_MIN_FONT &&
      el.getBoundingClientRect().height > maxHeight + 0.5
    ) {
      size = Math.max(ACH_COLUMN_MIN_FONT, size - 0.5);
      applySize(size);
    }
    setFontSize((prev) => (prev === size ? prev : size));
  }, [contentKey, maxHeight, fontsVersion]);

  // Major 字标随当前字号等比缩放（沿用原先 11px 字号配 12px 字标的比例）
  const markHeight = Math.round(fontSize * 1.09 * 10) / 10;

  return (
    <div
      ref={ref}
      style={{
        width: ACH_COLUMN_WIDTH,
        left,
        top,
        position: "absolute",
        fontFamily: "Inter, sans-serif",
        fontSize,
        fontWeight: 700,
        color,
        whiteSpace: "pre-line",
        lineHeight: ACH_COLUMN_LINE_HEIGHT,
      }}
    >
      {events.map((event, i) => (
        <span key={i} style={{ display: "block", minHeight: `${ACH_COLUMN_LINE_HEIGHT}em` }}>
          <EventName name={event} isMajor={majorEvents?.[i]} markHeight={markHeight} />
        </span>
      ))}
    </div>
  );
}

// 奖项（MVP / EVP）列表：实际不会超过 4 条，按 4 条上限放大字号。
// 13px 字号、行高 15px、行距 2px 时 4 条总高 3 + 8 + 8 + 4*15 + 3*2 = 85px，
// 面板底缘 186 + 85 = 271，仍在 NOTABLE TEAM ACHIEVEMENTS 标题（顶 280）上方。
// 单个赛事名过长时按实测宽度逐级缩小字号，保证单行容纳在面板内。
const AWARD_MAX_FONT = 13;
const AWARD_MIN_FONT = 9.5;
const AWARD_LINE_HEIGHT_RATIO = 1.18;
const AWARD_ROW_GAP = 2;
const AWARD_TEXT_MAX_WIDTH = 215; // MVP/EVP 面板内宽 224 - 竖条 3 - 间距 6
// 超过 4 条时沿用双列布局：每列可用文字宽度 = (224 - 列间距 12) / 2 - 竖条 3 - 间距 6 = 97px
const AWARD_COMPACT_MAX_FONT = 10;
const AWARD_COMPACT_MIN_FONT = 7.5;
const AWARD_COMPACT_TEXT_MAX_WIDTH = 97;

// 选手 ID 可用宽度：左侧起点 30，队徽左缘约 393，预留 18 间距。
const ID_BASE_FONT_SIZE = 77;
const ID_MAX_WIDTH = 345;
const ID_MIN_FONT_SIZE = 22;
const ID_FONT_FAMILY = "Orbitron, 'Roboto Condensed', sans-serif";

let idMeasureCanvas: HTMLCanvasElement | null = null;
let notableMeasureCanvas: HTMLCanvasElement | null = null;

function measureIdWidth(text: string, fontSize: number): number {
  if (typeof document === "undefined") return 0;
  if (!idMeasureCanvas) idMeasureCanvas = document.createElement("canvas");
  const ctx = idMeasureCanvas.getContext("2d");
  if (!ctx) return 0;
  ctx.font = `700 ${fontSize}px ${ID_FONT_FAMILY}`;
  return ctx.measureText(text).width;
}

// 按实际字宽自适应字号，超长时等比缩小并最终截断，避免与队徽重叠。
function layoutPlayerId(rawText: string, fontsVersion: number): { text: string; fontSize: number } {
  void fontsVersion;
  const text = rawText.trim();
  if (!text) return { text: "", fontSize: ID_BASE_FONT_SIZE };

  const baseWidth = measureIdWidth(text, ID_BASE_FONT_SIZE);
  if (baseWidth <= 0) {
    // Canvas 不可用时按字符数估算（Orbitron 粗体大写平均约 0.72em）
    const estimated = text.length * ID_BASE_FONT_SIZE * 0.72;
    const fontSize = estimated <= ID_MAX_WIDTH
      ? ID_BASE_FONT_SIZE
      : Math.max(ID_MIN_FONT_SIZE, Math.floor((ID_MAX_WIDTH / estimated) * ID_BASE_FONT_SIZE));
    return { text, fontSize };
  }

  if (baseWidth <= ID_MAX_WIDTH) return { text, fontSize: ID_BASE_FONT_SIZE };

  let fontSize = Math.max(
    ID_MIN_FONT_SIZE,
    Math.floor((ID_BASE_FONT_SIZE * ID_MAX_WIDTH) / baseWidth),
  );
  while (fontSize > ID_MIN_FONT_SIZE && measureIdWidth(text, fontSize) > ID_MAX_WIDTH) {
    fontSize -= 1;
  }

  let displayText = text;
  if (measureIdWidth(displayText, fontSize) > ID_MAX_WIDTH) {
    while (
      displayText.length > 1 &&
      measureIdWidth(`${displayText}…`, fontSize) > ID_MAX_WIDTH
    ) {
      displayText = displayText.slice(0, -1);
    }
    displayText = `${displayText}…`;
  }

  return { text: displayText, fontSize };
}

export const PlayerCard = forwardRef<HTMLDivElement, PlayerCardProps>(({ data }, ref) => {
  // 字体加载完成后重新测量 ID 宽度，保证自适应字号与最终渲染字体一致
  const [fontsVersion, setFontsVersion] = useState(0);
  useEffect(() => {
    let active = true;
    const fontSet = typeof document !== "undefined" ? document.fonts : undefined;
    if (!fontSet) return;
    const refresh = () => {
      if (active) setFontsVersion((v) => v + 1);
    };
    // 显式加载所有参与自适应测量的字体（Orbitron / Inter 700 / Inter 400），
    // 避免首次布局时用回退字体测得的行高偏小、字体替换后成就列折行增多却未重新收缩而溢出面板。
    Promise.all([
      fontSet.load(`700 ${ID_BASE_FONT_SIZE}px Orbitron`),
      fontSet.load(`700 ${ACH_COLUMN_MAX_FONT}px Inter`),
      fontSet.load("400 16px Inter"),
    ])
      .then(refresh)
      .catch(refresh);
    fontSet.ready.then(refresh).catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const playerIdLayout = useMemo(
    () => layoutPlayerId(data.basicInfo.playerId, fontsVersion),
    [data.basicInfo.playerId, fontsVersion],
  );

  const place1 = data.teamAchievements.find((x) => x.place === "1ST");
  const place2 = data.teamAchievements.find((x) => x.place === "2ND");
  const place3 = data.teamAchievements.find((x) => x.place === "3RD");

  const flagEmoji = countryFlags[data.basicInfo.nationality] || "🏳️";

  // 竖线颜色
  const goldBarColor = "rgb(244, 213, 151)";
  const defaultBarColor = "rgb(226, 221, 216)";
  // 奖项文字颜色
  const awardTextColor = "#fffff9";

  const notableMid = Math.ceil(data.notableStats.length / 2);
  const notableLeft = data.notableStats.slice(0, notableMid);
  const notableRight = data.notableStats.slice(notableMid);

  // NOTABLE STATS 面板：背景右缘收到 506，与 PERSONAL STATS / 奖项行 / NOTABLE TEAM ACHIEVEMENTS
  // 保持一致（同时也是让开 #13 名次与右下角品牌标识后的宽度）；左右两列各宽 221。
  // 面板高度随条目数收紧（背景高 = 上下留白 + 内容高度），文字从标题下方向下排列；
  // 条目多到超出卡片底部前再自动缩小字号，并用 Canvas 实测最长条目宽度避免溢出列宽。
  const NOTABLE_BLOCK_WIDTH = 496;
  const NOTABLE_BG_WIDTH = 492;
  const NOTABLE_COLUMN_WIDTH = 221;
  const NOTABLE_COLUMN_LEFT = 30;
  const NOTABLE_RIGHT_COLUMN_LEFT = 263;
  const NOTABLE_MAX_FONT = 13;
  const NOTABLE_MIN_FONT = 11;
  const NOTABLE_LINE_HEIGHT_RATIO = 1.3;
  const NOTABLE_ROW_GAP_RATIO = 0.85;
  const NOTABLE_PAD_Y = 16; // 背景内上下留白
  const NOTABLE_BG_OFFSET_TOP = 20; // 背景相对面板块的顶部偏移（上方留给 NOTABLE STATS 药丸标题）
  const NOTABLE_BASE_TOP = 705;
  const NOTABLE_PANEL_BOTTOM = 891; // 面板底缘上限（条目多时据此缩小字号/减行）
  const notableDotSize = (fontSize: number) => Math.max(4, Math.round(fontSize * 0.36));
  const notableItemGap = (fontSize: number) => Math.max(6, Math.round(fontSize * 0.5));
  const notableRowHeightFor = (fontSize: number) =>
    Math.max(15, Math.round(fontSize * NOTABLE_LINE_HEIGHT_RATIO));
  const notableRowGapFor = (fontSize: number) =>
    Math.max(2, Math.round(fontSize * NOTABLE_ROW_GAP_RATIO));
  const notableBlockHeightFor = (rows: number, fontSize: number) =>
    rows <= 0
      ? 0
      : rows * notableRowHeightFor(fontSize) + (rows - 1) * notableRowGapFor(fontSize);
  const measureInterWidth = (text: string, fontSize: number): number => {
    if (typeof document === "undefined") return 0;
    if (!notableMeasureCanvas) notableMeasureCanvas = document.createElement("canvas");
    const ctx = notableMeasureCanvas.getContext("2d");
    if (!ctx) return 0;
    // 与 NOTABLE TEAM ACHIEVEMENTS 正文一致：Inter 700（加粗）测量，避免加粗后实际更宽而溢出
    ctx.font = `700 ${fontSize}px Inter, sans-serif`;
    return ctx.measureText(text).width;
  };
  const fitNotableFont = (texts: string[], startFont: number): number => {
    let fontSize = startFont;
    const maxTextWidth = (size: number) =>
      NOTABLE_COLUMN_WIDTH - notableDotSize(size) - notableItemGap(size);
    while (fontSize > NOTABLE_MIN_FONT) {
      const widest = texts.reduce(
        (max, text) => Math.max(max, measureInterWidth(text, fontSize)),
        0
      );
      // Canvas 不可用时 measureInterWidth 恒为 0，直接认为放得下
      if (widest <= 0 || widest <= maxTextWidth(fontSize)) break;
      fontSize = Math.max(NOTABLE_MIN_FONT, fontSize - 0.5);
    }
    return fontSize;
  };

  // 奖项字号：按 EventName 的实际结构（Major 赛事去掉末尾 Major 并把字标宽度计入）测量名称宽度，
  // 所有 ≤4 条的面板共用一个字号，过长时从 13px 逐 0.5px 缩小，保证单行不溢出且两栏字体一致。
  type AwardLike = { event: string; isMajor?: boolean | null };
  const measureAwardNameWidth = (award: AwardLike, fontSize: number): number => {
    const markHeight = Math.round(fontSize * 1.09 * 10) / 10;
    const markWidth = (markHeight * 68) / 24;
    if (!isMajorEvent(award.event, award.isMajor)) {
      return measureInterWidth(award.event, fontSize);
    }
    const { text } = splitMajorSuffix(award.event);
    if (!text) return markWidth;
    const lastSpace = text.lastIndexOf(" ");
    if (lastSpace <= 0) return measureInterWidth(text, fontSize) + 3 + markWidth;
    return (
      measureInterWidth(`${text.slice(0, lastSpace)} `, fontSize) +
      measureInterWidth(text.slice(lastSpace + 1), fontSize) +
      3 +
      markWidth
    );
  };
  const awardFitLists = [
    ...(data.mvpAwards.length <= 4 ? data.mvpAwards : []),
    ...(data.evpAwards.length <= 4 ? data.evpAwards : []),
  ];
  let awardFontSize = AWARD_MAX_FONT;
  while (awardFontSize > AWARD_MIN_FONT) {
    const widest = awardFitLists.reduce(
      (max, award) => Math.max(max, measureAwardNameWidth(award, awardFontSize)),
      0
    );
    // Canvas 不可用时测量恒为 0，直接沿用最大字号
    if (widest <= 0 || widest <= AWARD_TEXT_MAX_WIDTH) break;
    awardFontSize = Math.max(AWARD_MIN_FONT, awardFontSize - 0.5);
  }
  const awardLineHeight = Math.round(awardFontSize * AWARD_LINE_HEIGHT_RATIO);
  const awardBarHeight = Math.max(10, Math.round(awardFontSize * 1.08));
  const awardMarkHeight = Math.round(awardFontSize * 1.09 * 10) / 10;

  // 超过 4 条的双列布局：同样按实际名称宽度（含 Major 字标）收缩字号，
  // 避免加粗后长赛事名在窄列中折行、撑高面板并压到下方成就标题。
  const compactAwards = [
    ...(data.mvpAwards.length > 4 ? data.mvpAwards : []),
    ...(data.evpAwards.length > 4 ? data.evpAwards : []),
  ];
  let awardCompactFont = AWARD_COMPACT_MAX_FONT;
  while (awardCompactFont > AWARD_COMPACT_MIN_FONT) {
    const widest = compactAwards.reduce(
      (max, award) => Math.max(max, measureAwardNameWidth(award, awardCompactFont)),
      0
    );
    if (widest <= 0 || widest <= AWARD_COMPACT_TEXT_MAX_WIDTH) break;
    awardCompactFont = Math.max(AWARD_COMPACT_MIN_FONT, awardCompactFont - 0.5);
  }
  const awardCompactLineHeight = Math.round(awardCompactFont * AWARD_LINE_HEIGHT_RATIO);
  const awardCompactMarkHeight = Math.round(awardCompactFont * 1.09 * 10) / 10;

  // 按实际填写顺序渲染个人数据；名称留空的待填项不显示。
  const personalStats = data.personalStats
    .map((stat) => ({ ...stat, label: stat.name.trim() }))
    .filter((stat) => stat.label.length > 0)
    .slice(0, MAX_PERSONAL_STATS);
  const rowGap =
    personalStats.length > 1
      ? Math.min(22, 144 / (personalStats.length - 1))
      : 22;
  // average 值作为柱状图基准：优先使用条目自定义的平均值，其次内置指标默认基准，最后回退自身数值。
  const statRows = personalStats.map((stat, index) => {
    const rawValue = Number.isFinite(stat.value) ? stat.value : 0;
    const normalizedName = normalizeStatName(stat.label);
    const preset = PERSONAL_STAT_PRESETS[normalizedName];
    const valueText = preset?.signed
      ? `+${rawValue}%`
      : preset?.percent
        ? `${rawValue}%`
        : String(rawValue);

    const customAverage = Number(stat.average);
    const average =
      Number.isFinite(customAverage) && customAverage > 0
        ? customAverage
        : preset?.average ?? Math.max(Math.abs(rawValue), 1);

    return {
      key: `${normalizedName || "custom"}-${index}`,
      label: stat.label,
      y: 36 + index * rowGap,
      average,
      rawValue,
      valueText,
      isRating: preset?.highlight ?? false,
    };
  });

  // 个人统计面板：宽度/右缘保持原样（11 + 3 + 492 = 506），只按条目数收紧上下高度，
  // 原固定 182px 高在条目少时底部会留出大片空白。
  const statBgHeight = Math.max(
    80,
    36 +
      Math.max(0, statRows.length - 1) * rowGap +
      16 + // 末行高度
      18 - // 末行下方留白
      14 // 背景距面板顶部的偏移
  );
  // AVERAGE 竖线底端与背景底缘保持 12px 间距
  const averageLineHeight = Math.max(24, statBgHeight - 32);

  // NOTABLE STATS 面板：PERSONAL STATS 的高度随条目数收紧（常见 3 条时底缘 583），
  // NOTABLE STATS 面板紧接其下（顶缘不超过 705）。面板高度由内容决定：
  // 背景高 = 上下留白 + 条目块高度，文字从背景顶部向下排列；
  // 条目足够多时才接近底缘上限 891，此时自动缩小字号，仍放不下则减少每列行数。
  const personalPanelBottom = 469 + statBgHeight + 14;
  const notableTop = Math.min(NOTABLE_BASE_TOP, personalPanelBottom + 12);
  const notableMaxBgHeight = Math.max(
    0,
    NOTABLE_PANEL_BOTTOM - notableTop - NOTABLE_BG_OFFSET_TOP
  );
  const notableAvailable = Math.max(0, notableMaxBgHeight - NOTABLE_PAD_Y * 2);
  const notableMinRowHeight = notableRowHeightFor(NOTABLE_MIN_FONT);
  const notableMinRowGap = notableRowGapFor(NOTABLE_MIN_FONT);
  const notableMaxRowsPerColumn = Math.max(
    1,
    Math.floor((notableAvailable + notableMinRowGap) / (notableMinRowHeight + notableMinRowGap))
  );
  const notableLeftTexts = notableLeft
    .slice(0, notableMaxRowsPerColumn)
    .map((x) => `${x.description} (${x.ranking})`);
  const notableRightTexts = notableRight
    .slice(0, notableMaxRowsPerColumn)
    .map((x) => `${x.description} (${x.ranking})`);
  const notableColumnRows = Math.max(notableLeftTexts.length, notableRightTexts.length);
  // 字号上限 13：从上限开始按可用高度收缩（放不下时每次减 0.5），保证每列条目完整可见
  let notableHeightFont = NOTABLE_MAX_FONT;
  while (
    notableHeightFont > NOTABLE_MIN_FONT &&
    notableBlockHeightFor(notableColumnRows, notableHeightFont) > notableAvailable
  ) {
    notableHeightFont = Math.max(NOTABLE_MIN_FONT, notableHeightFont - 0.5);
  }
  const notableFont = useMemo(
    () => fitNotableFont([...notableLeftTexts, ...notableRightTexts], notableHeightFont),
    [
      notableLeftTexts.join("\u0001"),
      notableRightTexts.join("\u0001"),
      notableHeightFont,
      fontsVersion,
    ]
  );
  const notableRowHeight = notableRowHeightFor(notableFont);
  const notableRowGap = notableRowGapFor(notableFont);
  const notableBlockHeight = notableBlockHeightFor(notableColumnRows, notableFont);
  // 背景高 = 上下留白 + 内容高度；0 条时仅保留上下留白形成紧凑空条
  const notableBgHeight = NOTABLE_PAD_Y * 2 + notableBlockHeight;
  const notablePanelHeight = NOTABLE_BG_OFFSET_TOP + notableBgHeight;
  // 文字从背景顶部向下排列（不随内容多少而居中）
  const notableListTop = NOTABLE_BG_OFFSET_TOP + NOTABLE_PAD_Y;
  const notableDot = notableDotSize(notableFont);
  const notableGap = notableItemGap(notableFont);

  // 右下角名次与品牌信息保持上游模板布局（不引入本地品牌定制）。

  return (
    <div
      ref={ref}
      style={{
        width: 800,
        height: 900,
        position: "relative",
        overflow: "hidden",
        background: "rgba(0,0,0,0)",
      }}
    >
      {/* Trophy background - 高斯模糊奖杯，左侧区域 */}
      <img
        src={`${figmaAssetsBase}/trophy.jpg`}
        alt="trophy"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: 500,
          height: 900,
          objectFit: "cover",
          filter: "blur(8px)",
          opacity: 1,
          zIndex: 0,
        }}
      />

      {/* 右下角黑色背景 */}
      <div
        style={{
          position: "absolute",
          left: 500,
          top: 600,
          width: 300,
          height: 300,
          backgroundColor: "#000000",
          zIndex: 0,
        }}
      />

      {/* 选手照片 - 右侧区域，带渐变边缘 */}
      <div
        style={{
          position: "absolute",
          left: 430,
          top: 0,
          width: 370,
          height: 700,
          zIndex: 0,
          overflow: "hidden",
        }}
      >
        <img
          src={data.photoUrl ? data.photoUrl : `${figmaAssetsBase}/17.png`}
          crossOrigin={data.photoUrl ? "anonymous" : undefined}
          alt={data.basicInfo.playerId}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center center",
          }}
        />
        {/* 左侧渐变遮罩 */}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 100,
            height: "100%",
            background: "linear-gradient(to right, rgba(0,0,0,1) 0%, rgba(0,0,0,0) 100%)",
          }}
        />
        {/* 底部渐变遮罩 */}
        <div
          style={{
            position: "absolute",
            left: 0,
            bottom: 0,
            width: "100%",
            height: 100,
            background: "linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0) 100%)",
          }}
        />
      </div>

      {/* Sponsors icons */}
      <img
        src={`${figmaAssetsBase}/1.svg`}
        alt="sponsor-mark"
        style={{ left: 687, top: 780, position: "absolute" }}
      />
      <img
        src={`${figmaAssetsBase}/2.svg`}
        alt="sponsor-mark"
        style={{ left: 555, top: 778, position: "absolute" }}
      />

      {/* Header block (Figma: left=8 top=2) */}
      <div style={{ width: 502, height: 138, left: 8, top: 0, position: "absolute" }}>
        {/* Top gold border */}
        <div
          style={{
            width: 493,
            height: 3,
            left: 6,
            top: 13,
            position: "absolute",
            background: "rgb(251, 208, 138)",
            borderRadius: "2px 2px 0 0",
            zIndex: 10,
          }}
        />
        {/* Header container with team logo background */}
        <div
          style={{
            width: 493,
            height: 113,
            left: 6,
            top: 16,
            position: "absolute",
            overflow: "hidden",
            borderRadius: "0 0 2px 2px",
          }}
        >
          {/* Frosted glass overlay */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "linear-gradient(90deg, rgba(26,22,16,0.95) 0%, rgba(26,22,16,0.7) 60%, rgba(26,22,16,0.5) 100%)",
              backdropFilter: "blur(2px)",
            }}
          />
          {/* Original header background image */}
          <img
            src={`${figmaAssetsBase}/30.png`}
            alt="header-bg"
            style={{
              width: "100%",
              height: "100%",
              position: "absolute",
              objectFit: "cover",
              mixBlendMode: "overlay",
              opacity: 0.8,
            }}
          />
          {/* Team logo badge: placed above all background overlays so it stays visible */}
          {data.teamLogoUrl && (
            <div
              style={{
                position: "absolute",
                right: 18,
                top: "50%",
                transform: "translateY(-50%)",
                width: 88,
                height: 88,
                padding: 9,
                boxSizing: "border-box",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "50%",
                // 中间灰底可同时衬托浅色与深色队徽，避免透明底造成黑色或白色 Logo 消失
                background: "linear-gradient(145deg, #8f887b 0%, #686257 100%)",
                border: "1px solid rgba(240,209,162,0.6)",
                boxShadow: "0 4px 16px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.14)",
                zIndex: 2,
              }}
            >
              <img
                src={data.teamLogoUrl}
                crossOrigin={/^https?:\/\//i.test(data.teamLogoUrl) ? "anonymous" : undefined}
                alt="team-logo"
                style={{
                  width: "100%",
                  height: "100%",
                  display: "block",
                  objectFit: "contain",
                  filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.55))",
                }}
              />
            </div>
          )}
        </div>

        {/* Player ID - shrink to fit between left edge and team logo */}
        <div
          style={{
            width: ID_MAX_WIDTH,
            height: 68,
            left: 30,
            top: 24,
            position: "absolute",
            fontFamily: ID_FONT_FAMILY,
            fontSize: playerIdLayout.fontSize,
            fontWeight: 700,
            lineHeight: "68px",
            color: "#EEC98C",
            whiteSpace: "nowrap",
            overflow: "visible",
          }}
        >
          {playerIdLayout.text}
        </div>

        {/* Bottom info row with flex layout */}
        <div
          style={{
            left: 30,
            right: 118,
            top: 96,
            position: "absolute",
            display: "flex",
            alignItems: "center",
            overflow: "hidden",
            fontFamily: "'Industry', 'Rajdhani', sans-serif",
            fontSize: 14,
          }}
        >
          {/* Flag */}
          <img
            src={`https://flagcdn.com/w40/${data.basicInfo.nationality.toLowerCase()}.png`}
            alt={`flag-${data.basicInfo.nationality}`}
            style={{
              width: 18,
              height: 12,
              objectFit: "cover",
              borderRadius: 1,
              filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.6))",
              marginRight: 12,
            }}
          />
          {/* Real Name */}
          <span
            style={{
              fontWeight: 700,
              color: "rgb(203, 202, 198)",
              whiteSpace: "nowrap",
            }}
          >
            {data.basicInfo.realName}
          </span>
          {/* Age - 8px gap from name */}
          <span
            style={{
              fontWeight: 400,
              color: "rgb(173, 170, 165)",
              whiteSpace: "nowrap",
              marginLeft: 20,
              marginRight: 12,
            }}
          >
            {data.basicInfo.age} years
          </span>
          {/* Dot separator */}
          <span
            style={{
              color: "rgb(173, 170, 165)",
              fontSize: 10,
              marginRight: 12,
            }}
          >
            •
          </span>
          {/* Team */}
          <span
            style={{
              fontWeight: 400,
              color: "rgb(173, 170, 165)",
              whiteSpace: "nowrap",
            }}
          >
            {data.basicInfo.team}
          </span>
        </div>
      </div>

      {/* Awards */}
      {/* MVP Awards Section */}
      <div style={{ width: 131, height: 26, left: 22, top: 170, position: "absolute", zIndex: 5 }}>
        <div
          style={{
            width: 127,
            height: 22,
            left: 3,
            top: 3,
            position: "absolute",
            background: "#1A1610",
            border: "1px rgb(228, 203, 162) solid",
            borderRadius: 6,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <span
            style={{
              fontFamily: "Inter, sans-serif",
              fontSize: 13,
              fontWeight: 400,
              color: "rgb(228, 203, 162)",
              letterSpacing: "0.02em",
              whiteSpace: "nowrap",
            }}
          >
            MVP AWARDS
          </span>
        </div>
      </div>

      {/* MVP card with dynamic height - two columns when > 4 items；初始高度与 EVP 面板一致（top 186 / minHeight 55） */}
      <div
        style={{
          left: 15,
          top: 186,
          position: "absolute",
          width: 241,
          minHeight: 55,
          padding: "8px 10px 8px 6px",
          background: "linear-gradient(180deg, rgba(26,22,16,0.95) 0%, rgba(30,26,18,0.9) 100%)",
          borderTop: "3px solid rgb(240, 208, 158)",
          boxSizing: "border-box",
        }}
      >
        {data.mvpAwards.length > 4 ? (
          <div style={{ display: "flex", gap: 12 }}>
            {/* Left column - first 4 items */}
            <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
              {data.mvpAwards.slice(0, 4).map((award, idx) => (
                <div key={`mvp-${idx}`} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div style={{ width: 3, height: 12, flexShrink: 0, background: award.isGold ? goldBarColor : defaultBarColor }} />
                  <span style={{ minWidth: 0, fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: awardCompactFont, lineHeight: `${awardCompactLineHeight}px`, color: awardTextColor }}><EventName name={award.event} isMajor={award.isMajor} markHeight={awardCompactMarkHeight} /></span>
                </div>
              ))}
            </div>
            {/* Right column - remaining items */}
            <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
              {data.mvpAwards.slice(4).map((award, idx) => (
                <div key={`mvp-r-${idx}`} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div style={{ width: 3, height: 12, flexShrink: 0, background: award.isGold ? goldBarColor : defaultBarColor }} />
                  <span style={{ minWidth: 0, fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: awardCompactFont, lineHeight: `${awardCompactLineHeight}px`, color: awardTextColor }}><EventName name={award.event} isMajor={award.isMajor} markHeight={awardCompactMarkHeight} /></span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: AWARD_ROW_GAP }}>
            {data.mvpAwards.map((award, idx) => (
              <div key={`mvp-${idx}`} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ width: 3, height: awardBarHeight, flexShrink: 0, background: award.isGold ? goldBarColor : defaultBarColor }} />
                <span style={{ minWidth: 0, fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: awardFontSize, lineHeight: `${awardLineHeight}px`, color: awardTextColor }}><EventName name={award.event} isMajor={award.isMajor} markHeight={awardMarkHeight} /></span>
              </div>
            ))}
            {data.mvpAwards.length === 0 && (
              <span style={{ fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: awardFontSize, lineHeight: `${awardLineHeight}px`, color: awardTextColor, opacity: 0.5 }}>-</span>
            )}
          </div>
        )}
      </div>

      {/* EVP Awards Section */}
      <div style={{ width: 127, height: 24, left: 276, top: 171, position: "absolute", zIndex: 5 }}>
        <div
          style={{
            width: 124,
            height: 22,
            left: 2,
            top: 2,
            position: "absolute",
            background: "#18150F",
            border: "1px rgb(228, 203, 162) solid",
            borderRadius: 6,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <span
            style={{
              fontFamily: "Inter, sans-serif",
              fontSize: 13,
              fontWeight: 500,
              color: "rgb(228, 203, 162)",
              whiteSpace: "nowrap",
            }}
          >
            EVP AWARDS
          </span>
        </div>
      </div>

      {/* EVP card with dynamic height */}
      <div
        style={{
          left: 266,
          top: 186,
          position: "absolute",
          width: 240,
          minHeight: 55,
          padding: "8px 10px 8px 6px",
          background: "linear-gradient(180deg, rgba(24,21,15,0.95) 0%, rgba(28,24,16,0.9) 100%)",
          borderTop: "3px solid rgb(240, 208, 158)",
          boxSizing: "border-box",
        }}
      >
        {data.evpAwards.length > 4 ? (
          <div style={{ display: "flex", gap: 12 }}>
            {/* Left column - first 4 items */}
            <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
              {data.evpAwards.slice(0, 4).map((award, idx) => (
                <div key={`evp-${idx}`} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div style={{ width: 3, height: 12, flexShrink: 0, background: award.isGold ? goldBarColor : defaultBarColor }} />
                  <span style={{ minWidth: 0, fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: awardCompactFont, lineHeight: `${awardCompactLineHeight}px`, color: awardTextColor }}><EventName name={award.event} isMajor={award.isMajor} markHeight={awardCompactMarkHeight} /></span>
                </div>
              ))}
            </div>
            {/* Right column - remaining items */}
            <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
              {data.evpAwards.slice(4).map((award, idx) => (
                <div key={`evp-r-${idx}`} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div style={{ width: 3, height: 12, flexShrink: 0, background: award.isGold ? goldBarColor : defaultBarColor }} />
                  <span style={{ minWidth: 0, fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: awardCompactFont, lineHeight: `${awardCompactLineHeight}px`, color: awardTextColor }}><EventName name={award.event} isMajor={award.isMajor} markHeight={awardCompactMarkHeight} /></span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: AWARD_ROW_GAP }}>
            {data.evpAwards.map((award, idx) => (
              <div key={`evp-${idx}`} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ width: 3, height: awardBarHeight, flexShrink: 0, background: award.isGold ? goldBarColor : defaultBarColor }} />
                <span style={{ minWidth: 0, fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: awardFontSize, lineHeight: `${awardLineHeight}px`, color: awardTextColor }}><EventName name={award.event} isMajor={award.isMajor} markHeight={awardMarkHeight} /></span>
              </div>
            ))}
            {data.evpAwards.length === 0 && (
              <span style={{ fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: awardFontSize, lineHeight: `${awardLineHeight}px`, color: awardTextColor, opacity: 0.5 }}>-</span>
            )}
          </div>
        )}
      </div>

      {/* Achievements block：背景右缘 9 + 5 + 492 = 506，与 PERSONAL STATS 对齐 */}
      <div style={{ width: 499, height: 160, left: 9, top: 276, position: "absolute" }}>
        {/* 半透明毛玻璃背景 */}
        <div
          style={{
            width: 492,
            height: 129,
            left: 5,
            top: 24,
            position: "absolute",
            background: "rgba(30, 28, 24, 0.85)",
            backdropFilter: "blur(8px)",
            borderRadius: 2,
            borderTop: "2px solid rgb(240, 209, 162)",
          }}
        />
        <img src={`${figmaAssetsBase}/31.svg`} alt="m1" style={{ left: 21, top: 35, position: "absolute" }} />
        <img src={`${figmaAssetsBase}/35.svg`} alt="m2" style={{ left: 180, top: 35, position: "absolute" }} />
        <img src={`${figmaAssetsBase}/34.svg`} alt="m3" style={{ left: 339, top: 35, position: "absolute" }} />

        <div style={{ width: 299, height: 26, left: 13, top: 4, position: "absolute" }}>
          <div
            style={{
              width: 296,
              height: 23,
              left: 3,
              top: 3,
              position: "absolute",
              background: "#1A160E",
              borderRadius: 6,
              border: "1px rgb(228, 203, 162) solid",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span
              style={{
                fontFamily: "Inter, sans-serif",
                fontSize: 15,
                fontWeight: 400,
                color: "rgb(228, 203, 162)",
                whiteSpace: "nowrap",
              }}
            >
              NOTABLE TEAM ACHIEVEMENTS
            </span>
          </div>
        </div>

        {/* 1ST */}
        <div
          style={{
            left: 47,
            top: 37,
            position: "absolute",
            fontFamily: "Inter, sans-serif",
            fontSize: 15,
            fontWeight: 400,
            color: "#BCA677",
          }}
        >
          1ST
        </div>
        <AchievementColumn
          events={toLines(place1?.events ?? [], 6)}
          majorEvents={place1?.majorEvents}
          left={21}
          top={60}
          maxHeight={81}
          fontsVersion={fontsVersion}
          color={awardTextColor}
        />

        {/* 2ND */}
        <div
          style={{
            left: 206,
            top: 37,
            position: "absolute",
            fontFamily: "Inter, sans-serif",
            fontSize: 15,
            fontWeight: 400,
            color: "#ACA8A4",
          }}
        >
          2ND
        </div>
        <AchievementColumn
          events={toLines(place2?.events ?? [], 6)}
          majorEvents={place2?.majorEvents}
          left={180}
          top={58}
          maxHeight={83}
          fontsVersion={fontsVersion}
          color={awardTextColor}
        />

        {/* 3RD */}
        <div
          style={{
            left: 365,
            top: 37,
            position: "absolute",
            fontFamily: "Inter, sans-serif",
            fontSize: 15,
            fontWeight: 400,
            color: "#B68465",
          }}
        >
          3RD
        </div>
        <AchievementColumn
          events={toLines(place3?.events ?? [], 6)}
          majorEvents={place3?.majorEvents}
          left={339}
          top={58}
          maxHeight={83}
          fontsVersion={fontsVersion}
          color={awardTextColor}
        />
      </div>

      {/* Personal stats */}
      <div style={{ width: 499, height: statBgHeight + 14, left: 11, top: 469, position: "absolute" }}>
        {/* 半透明毛玻璃背景 */}
        <div
          style={{
            width: 492,
            height: statBgHeight,
            left: 3,
            top: 14,
            position: "absolute",
            background: "rgba(30, 28, 24, 0.85)",
            backdropFilter: "blur(8px)",
            borderRadius: 2,
            borderTop: "2px solid rgb(240, 209, 162)",
          }}
        />

        <div style={{ width: 198, height: 24, left: 17, top: -4, position: "absolute" }}>
          <div
            style={{
              width: 195,
              height: 22,
              left: 2,
              top: 2,
              position: "absolute",
              background: "#19160E",
              borderRadius: 6,
              border: "1px rgb(228, 203, 162) solid",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span
              style={{
                fontFamily: "Inter, sans-serif",
                fontSize: 15,
                fontWeight: 400,
                color: "rgb(228, 203, 162)",
                whiteSpace: "nowrap",
              }}
            >
              PERSONAL STATS
            </span>
          </div>
        </div>

        <div
          style={{
            width: 48,
            height: 13,
            left: 245,
            top: 19,
            position: "absolute",
            fontFamily: "Inter, sans-serif",
            fontSize: 10,
            fontWeight: 700,
            color: "#A8A399",
          }}
        >
          AVERAGE
        </div>

        {/* AVERAGE 下方的竖线 - zIndex确保在柱状图上层 */}
        <div
          style={{
            width: 2,
            height: averageLineHeight,
            left: 268,
            top: 34,
            position: "absolute",
            background: "rgb(84, 87, 80)",
            zIndex: 10,
          }}
        />

        {statRows.map((row) => {
          // 以 average 值为基准计算百分比，average 对应竖线位置（约 145px 宽度）
          // 柱状图最大宽度 220px，average 位置在 145px 处
          const averageBarWidth = 145;
          const fullBarWidth = 220;
          const percentage = row.average > 0 ? row.rawValue / row.average : 0;
          const barWidth = Math.max(0, Math.min(fullBarWidth, Math.round(averageBarWidth * percentage)));

          // 渐变色：灰色从左侧深灰(70,81,85)到右侧浅灰(220,218,211)，金色从#f2d7af到#f3d090
          const fillGradient = row.isRating
            ? "linear-gradient(90deg, #f2d7af 0%, #f3d090 100%)"
            : "linear-gradient(90deg, rgb(70, 81, 85) 0%, rgb(220, 218, 211) 100%)";

          return (
            <div key={row.key}>
              <div
                style={{
                  left: 12,
                  top: row.y,
                  width: 104,
                  position: "absolute",
                  fontFamily: "Inter, sans-serif",
                  fontSize: row.label === "ADR" ? 12 : 11,
                  fontWeight: 700,
                  color: awardTextColor,
                  letterSpacing: "0.02em",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {row.label}
              </div>

              <div
                style={{
                  left: 123,
                  top: row.y,
                  position: "absolute",
                  width: `${barWidth}px`,
                  height: 16,
                  background: fillGradient,
                  borderRadius: 3,
                }}
              />

              <div
                style={{
                  left: 123 + barWidth + 10,
                  top: row.y,
                  position: "absolute",
                  fontFamily: "Inter, sans-serif",
                  fontSize: 12,
                  fontWeight: 700,
                  color: awardTextColor,
                  whiteSpace: "nowrap",
                }}
              >
                {row.valueText}
              </div>
            </div>
          );
        })}
      </div>

      {/* Notable stats */}
      <div
        style={{
          width: NOTABLE_BLOCK_WIDTH,
          height: notablePanelHeight,
          left: 12,
          top: notableTop,
          position: "absolute",
        }}
      >
        {/* 半透明毛玻璃背景 */}
        <div
          style={{
            width: NOTABLE_BG_WIDTH,
            height: notableBgHeight,
            left: 2,
            top: 20,
            position: "absolute",
            background: "rgba(30, 28, 24, 0.85)",
            backdropFilter: "blur(8px)",
            borderRadius: 2,
            borderTop: "2px solid rgb(240, 209, 162)",
          }}
        />

        <div style={{ width: 201, height: 24, left: 14, top: 6, position: "absolute" }}>
          <div
            style={{
              width: 196,
              height: 22,
              left: 3,
              top: 2,
              position: "absolute",
              background: "#1B170F",
              border: "1px rgb(228, 203, 162) solid",
              borderRadius: 6,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span
              style={{
                fontFamily: "Inter, sans-serif",
                fontSize: 13,
                fontWeight: 400,
                color: "rgb(228, 203, 162)",
                whiteSpace: "nowrap",
              }}
            >
              NOTABLE STATS
            </span>
          </div>
        </div>

        {/* left column */}
        <div style={{ left: NOTABLE_COLUMN_LEFT, top: notableListTop, width: NOTABLE_COLUMN_WIDTH, position: "absolute" }}>
          {notableLeftTexts.map((text, index) => (
            <div
              key={`${index}-${text}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: notableGap,
                height: notableRowHeight,
                marginBottom: index === notableLeftTexts.length - 1 ? 0 : notableRowGap,
              }}
            >
              <img src={`${figmaAssetsBase}/10.svg`}
                alt="dot"
                style={{ width: notableDot, height: notableDot, flexShrink: 0 }}
              />
              <span style={{ fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: notableFont, lineHeight: `${notableRowHeight}px`, color: awardTextColor, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", flex: "1 1 auto", minWidth: 0 }}>{text}</span>
            </div>
          ))}
        </div>

        {/* right column */}
        <div style={{ left: NOTABLE_RIGHT_COLUMN_LEFT, top: notableListTop, width: NOTABLE_COLUMN_WIDTH, position: "absolute" }}>
          {notableRightTexts.map((text, index) => (
            <div
              key={`${index}-${text}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: notableGap,
                height: notableRowHeight,
                marginBottom: index === notableRightTexts.length - 1 ? 0 : notableRowGap,
              }}
            >
              <img src={`${figmaAssetsBase}/10.svg`}
                alt="dot"
                style={{ width: notableDot, height: notableDot, flexShrink: 0 }}
              />
              <span style={{ fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: notableFont, lineHeight: `${notableRowHeight}px`, color: awardTextColor, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", flex: "1 1 auto", minWidth: 0 }}>{text}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Rank */}
      <div
        style={{
          width: 170,
          height: 80,
          left: 567,
          top: 645,
          position: "absolute",
          fontFamily: "Inter, sans-serif",
          fontSize: 93,
          fontWeight: 600,
          color: "#EACA95",
          whiteSpace: "nowrap",
        }}
      >
        #{data.basicInfo.rank}
      </div>

      <div
        style={{
          width: 103,
          height: 20,
          left: 577,
          top: 778,
          position: "absolute",
          fontFamily: "Inter, sans-serif",
          fontSize: 17,
          fontWeight: 400,
          color: "#D0D0D0",
        }}
      >
        HLTV 1XBET
      </div>

      <div
        style={{
          width: 63,
          left: 706,
          top: 780,
          position: "absolute",
          fontFamily: "Inter, sans-serif",
          fontSize: 12,
          fontWeight: 400,
          color: "#A0A0A0",
        }}
      >
        Skin.Club
      </div>

      <div
        style={{
          width: 146,
          height: 16,
          left: 589,
          top: 803,
          position: "absolute",
          fontFamily: "Inter, sans-serif",
          fontSize: 10,
          fontWeight: 400,
          color: "#A0A0A0",
          letterSpacing: "0.1em",
          textTransform: "uppercase",
        }}
      >
        HLTV TOP 20 / {data.basicInfo.year}
      </div>
    </div>
  );
});

PlayerCard.displayName = "PlayerCard";
