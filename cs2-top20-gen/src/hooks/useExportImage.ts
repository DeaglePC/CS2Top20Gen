import { RefObject, useState, useCallback } from "react";
import { toPng } from "html-to-image";

interface UseExportImageOptions {
  scale?: number;
  backgroundColor?: string | null;
}

export function useExportImage(
  cardRef: RefObject<HTMLDivElement>,
  options: UseExportImageOptions = {}
) {
  const [isExporting, setIsExporting] = useState(false);

  const { scale = 2, backgroundColor = null } = options;

  const exportAsImage = useCallback(
    async (filename: string = "hltv-top20-card"): Promise<void> => {
      const node = cardRef.current;
      if (!node) {
        console.error("Card ref is not available");
        return;
      }

      setIsExporting(true);

      try {
        // html-to-image 通过 SVG foreignObject 交由浏览器原生排版，避免 canvas 手工重绘造成的
        // 字体基线偏移、文字裁切和现代 CSS（模糊、混合模式）丢失。导出前确保字体与图片均已就绪。
        if (document.fonts?.ready) {
          await document.fonts.ready;
        }
        const images = Array.from(node.querySelectorAll("img"));
        await Promise.all(
          images.map(async (img) => {
            if (img.complete && img.naturalWidth > 0) return;
            if (img.decode) {
              await img.decode().catch(() => {});
              return;
            }
            await new Promise<void>((resolve) => {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            });
          })
        );
        // 等待一帧，确保字体加载完成后触发的重新测量已反映到 DOM
        await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));

        const dataUrl = await toPng(node, {
          pixelRatio: scale,
          cacheBust: true,
          backgroundColor: backgroundColor ?? undefined,
          preferredFontFormat: "woff2",
          waitForFonts: true,
          timeout: 60000,
        });

        const link = document.createElement("a");
        link.download = `${filename}.png`;
        link.href = dataUrl;
        link.click();
      } catch (error) {
        console.error("Export failed:", error);
      }

      setIsExporting(false);
    },
    [cardRef, scale, backgroundColor]
  );

  return { exportAsImage, isExporting };
}
