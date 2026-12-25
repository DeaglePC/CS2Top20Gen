import type { CSSProperties } from "react";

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
  const width = (height * 68) / 24;
  return (
    <svg
      viewBox="0 0 68 24"
      width={width}
      height={height}
      role="img"
      aria-label="Major"
      style={{ display: "inline-block", flexShrink: 0, overflow: "visible", ...style }}
    >
      <defs>
        <linearGradient id="major-mark-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fffbe2" />
          <stop offset="38%" stopColor="#ffe8a6" />
          <stop offset="72%" stopColor="#f8d170" />
          <stop offset="100%" stopColor="#eaba52" />
        </linearGradient>
      </defs>
      <circle cx="3" cy="17" r="2.1" fill="url(#major-mark-gold)" />
      <text
        x="5.5"
        y="19.5"
        fontFamily="'Playfair Display', Georgia, 'Times New Roman', serif"
        fontStyle="italic"
        fontWeight={900}
        fontSize={20}
        fill="url(#major-mark-gold)"
      >
        Major
      </text>
      <circle cx="65.3" cy="6.6" r="2.1" fill="url(#major-mark-gold)" />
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
      style={{ marginLeft: text ? 3 : 0, verticalAlign: "-0.12em", transform: "translateY(0.06em)" }}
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
