import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  root: "src",
  base: "./",
  build: {
    outDir: "../docs",
    // docs/ 里有 Google 站点验证文件，不能清空目录
    emptyOutDir: false,
    target: "es2020",
  },
  plugins: [solid(), viteSingleFile()],
});
