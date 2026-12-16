# PaperCheck 在线版

发布地址为 [hanglee21.github.io/Paper-Check](https://hanglee21.github.io/Paper-Check/)。GitHub Pages 使用 main 分支的 /docs 目录和 .nojekyll。资源均使用相对路径。工作台不依赖远程分析服务。

## 预览和维护

在仓库根目录执行 `python -m http.server 8018 --bind 127.0.0.1 --directory docs`，然后用近期版本的 Chrome、Edge 或 Firefox 打开 http://127.0.0.1:8018/ 。请使用 HTTP，直接双击 index.html 会受浏览器的模块加载限制。单独的课堂演示 HTML 可以离线双击运行。

- 运行 `node tests/pages.test.mjs` 检查重复片段、缺失值、翻转方向和统计复算。建议使用 Node.js 22.12 以上。
- 案例快照由完整版生成。更新 static/demos 时，把两份 HTML 和两份 PDF 同步到 docs/demos。demo.mp4 是 96 秒工作台演示。
- sample.csv 的两列取自 [Nature 论文图 5e](https://doi.org/10.1038/s41586-026-10750-x) 的 Source Data Fig. 5 工作簿，工作表 5e，区域 G4:K4 和 AI4:AM4。每个区域在示例中转置为一列。检验代码与读者导入的数据共用。

## 分析范围

- 表格忽略空白或非数值单元格。跨列相同比较保留行位置，要求至少连续四行完全相同，且片段中至少有两个不同数值。最多展示十二组。列方差按样本方差计算。至少八项时按 1.5 倍四分位距提示极端值。小数部分为 0.5 的记录至少五项且占一半时提示取整。至少十个非整数且其中六成以上的十分位相同时提示小数集中。这些是描述性筛查规则。
- PDF 最多扫描 60 页，复算最多 80 项能定位统计量、整数自由度和 P 值的常见表达式。等号匹配考虑统计量与 P 值的舍入区间。图片只比较整图，PDF 只选取最多 60 个可解码且有纹理的内嵌位图，宽高比的对数差不超过 0.1，最高灰度相关系数达到 0.97 时列为候选。只在 PDF 文本层查找来源。扫描件、复杂排版和矢量图可能缺失。
- 单独图片使用 40 × 40 灰度缩略图，对原向、水平翻转、垂直翻转、旋转 180° 分别计算 Pearson 相关系数。
- 单文件最多 48 MiB，文本表格最多 8 MB，解析 Excel 时限制解压大小。工作表公式仅读取缓存结果。文件仅在当前浏览器中分析，页面刷新后需重新选择文件。

## 随站分发的依赖

| 包 | 随站资源 | 许可 |
| --- | --- | --- |
| pdfjs-dist 4.10.38 | build/pdf.min.mjs 和 pdf.worker.min.mjs 改名为 pdf.js 和 pdf.worker.js，并附带 cmaps | [Apache 2.0](vendor/pdfjs-dist-LICENSE.txt) · [CMaps](vendor/cmaps/LICENSE) |
| fflate 0.8.2 | umd/index.js | [MIT](vendor/fflate-LICENSE.txt) |
| Papa Parse 5.5.3 | papaparse.min.js | [MIT](vendor/papaparse-LICENSE.txt) |
| jStat 1.9.6 | dist/jstat.min.js | [MIT](vendor/jstat-LICENSE.txt) |
