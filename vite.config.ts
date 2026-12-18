import { defineConfig, Plugin } from "vite";
import type { OutputAsset } from "rollup";

/**
 * 把构建产物（JS / CSS）内联回 index.html，
 * 保持和之前 Parcel 一致的"单文件"输出，
 * 这样 docs/index.html 依然可以直接另存为离线使用。
 */
function inlineSingleFile(): Plugin {
  return {
    name: "inline-single-file",
    enforce: "post",
    generateBundle(_options, bundle) {
      const htmlAsset = Object.values(bundle).find(
        (item): item is OutputAsset =>
          item.type === "asset" && item.fileName.endsWith(".html")
      );
      if (!htmlAsset || typeof htmlAsset.source !== "string") return;

      // bundle 的 key 与 HTML 中的相对路径一致（去掉前导 ./ 和 /）
      const resolveKey = (url: string) =>
        url.replace(/^[./]+/, "").split("?")[0];

      const inlined = new Set<string>();
      let html = htmlAsset.source;

      // 内联 <script type="module" src="...">
      html = html.replace(
        /<script\b([^>]*?)\bsrc="([^"]+)"([^>]*)><\/script>/g,
        (full, before: string, src: string, after: string) => {
          if (!/type="module"/.test(before + after)) return full;
          const key = resolveKey(src);
          const chunk = bundle[key];
          if (!chunk || chunk.type !== "chunk") return full;
          const code = chunk.code.replace(/<\/script/gi, "<\\/script");
          inlined.add(key);
          return `<script type="module">${code}</script>`;
        }
      );

      // 内联 <link rel="stylesheet" href="...">
      html = html.replace(
        /<link\b[^>]*rel="stylesheet"[^>]*>/g,
        (full) => {
          const href = full.match(/href="([^"]+)"/)?.[1];
          if (!href) return full;
          const key = resolveKey(href);
          const asset = bundle[key];
          if (!asset || asset.type !== "asset") return full;
          const css = String(asset.source).replace(
            /<\/style/gi,
            "<\\/style"
          );
          inlined.add(key);
          return `<style>${css}</style>`;
        }
      );

      // 移除已内联资源对应的 modulepreload 与 bundle 条目
      html = html.replace(/<link\b[^>]*rel="modulepreload"[^>]*>/g, (full) => {
        const href = full.match(/href="([^"]+)"/)?.[1];
        return href && inlined.has(resolveKey(href)) ? "" : full;
      });

      for (const key of inlined) delete bundle[key];
      htmlAsset.source = html;
    },
  };
}

export default defineConfig({
  root: "src",
  base: "./",
  build: {
    outDir: "../docs",
    // docs/ 里有 Google 站点验证文件，不能清空目录
    emptyOutDir: false,
    target: "es2020",
    assetsInlineLimit: 1024 * 1024,
  },
  plugins: [inlineSingleFile()],
});
