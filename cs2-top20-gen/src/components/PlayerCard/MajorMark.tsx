import type { CSSProperties } from "react";

// 字标高度相对字号的比例（原为 1.09），调大后更醒目；宽度按 viewBox 等比计算。
export const MAJOR_MARK_RATIO = 1.32;
export const MAJOR_MARK_VIEW_WIDTH = 82;
export const MAJOR_MARK_VIEW_HEIGHT = 26;
export const majorMarkHeight = (fontSize: number) =>
  Math.round(fontSize * MAJOR_MARK_RATIO * 10) / 10;
export const majorMarkWidth = (height: number) =>
  (height * MAJOR_MARK_VIEW_WIDTH) / MAJOR_MARK_VIEW_HEIGHT;

/**
 * Major 赛事字标：金色衬线斜体「Major」，两侧带圆点，参照 HLTV 赛事页的 Major 标识样式。
 * 使用内联 SVG 文本（而非 background-clip: text），保证 html-to-image 导出 PNG 时一致渲染。
 */
export function MajorMark({
  height = 12,
  style,
}: {
  height?: number;
  style?: CSSProperties;
}) {
  const width = majorMarkWidth(height);
  return (
    <svg
      viewBox={`0 0 ${MAJOR_MARK_VIEW_WIDTH} ${MAJOR_MARK_VIEW_HEIGHT}`}
      width={width}
      height={height}
      role="img"
      aria-label="Major"
      style={{ display: "inline-block", flexShrink: 0, overflow: "visible", ...style }}
    >
      <defs>
        <linearGradient id="major-mark-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fffdf0" />
          <stop offset="28%" stopColor="#fff0b8" />
          <stop offset="60%" stopColor="#ffd76a" />
          <stop offset="100%" stopColor="#f5b12f" />
        </linearGradient>
      </defs>
      <circle cx="3.2" cy="18.6" r="2.4" fill="url(#major-mark-gold)" stroke="#3a2408" strokeWidth={0.8} />
      <text
        x="5.5"
        y="21"
        fontFamily="'Playfair Display', Georgia, 'Times New Roman', serif"
        fontStyle="italic"
        fontWeight={900}
        fontSize={24}
        fill="url(#major-mark-gold)"
        stroke="#3a2408"
        strokeWidth={1.15}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        Major
      </text>
      <circle cx="77.2" cy="7" r="2.4" fill="url(#major-mark-gold)" stroke="#3a2408" strokeWidth={0.8} />
    </svg>
  );
}

// 赛事名称里是否包含独立的 “Major” 单词（如 “SL Budapest Major”）
export function hasMajorKeyword(name: string): boolean {
  return /\bmajor\b/i.test(name);
}

/**
 * 赛事是否为 Major：优先使用手动标记（true/false），未标记时按名称自动识别。
 */
export function isMajorEvent(name: string, flag?: boolean | null): boolean {
  return typeof flag === "boolean" ? flag : hasMajorKeyword(name);
}

/**
 * 去掉赛事名末尾的 “Major”（及前置分隔符），让字标替代这段文字：
 * “SL Budapest Major” -> “SL Budapest”；名称只有 “Major” 时返回空字符串（仅显示字标）。
 */
export function splitMajorSuffix(name: string): { text: string; stripped: boolean } {
  const trimmed = name.trim();
  const match = trimmed.match(/\s*(?:[-–—:|]\s*)?\bmajor\b\s*$/i);
  if (!match || match.index === undefined) return { text: trimmed, stripped: false };
  return { text: trimmed.slice(0, match.index).trim(), stripped: true };
}

/**
 * 卡片上的赛事名称：Major 赛事在名称后内联渲染金色 Major 字标（末尾的 “Major” 文字由字标替代）。
 */
export function EventName({
  name,
  isMajor,
  markHeight = 12,
}: {
  name: string;
  isMajor?: boolean | null;
  markHeight?: number;
}) {
  if (!isMajorEvent(name, isMajor)) return <>{name}</>;
  const { text } = splitMajorSuffix(name);
  // 字标与最后一个单词绑定为不可拆分的整体，空间不足时在单词边界换行（如 “StarLadder” / “Budapest •Major•”），
  // 避免字标单独掉到下一行。
  const lastSpace = text.lastIndexOf(" ");
  const mark = (
    <MajorMark
      height={markHeight}
      style={{ marginLeft: text ? 4 : 0, verticalAlign: "-0.14em", transform: "translateY(0.05em)" }}
    />
  );
  if (lastSpace <= 0) {
    return (
      <span style={{ whiteSpace: "nowrap" }}>
        {text}
        {mark}
      </span>
    );
  }
  return (
    <>
      {text.slice(0, lastSpace)}{" "}
      <span style={{ whiteSpace: "nowrap" }}>
        {text.slice(lastSpace + 1)}
        {mark}
      </span>
    </>
  );
}
