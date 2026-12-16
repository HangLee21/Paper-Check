# PaperCheck · 论文数据核查工作台

**[打开在线工作台 · 免安装](https://hanglee21.github.io/Paper-Check/)**　／　[课堂案例](https://hanglee21.github.io/Paper-Check/#examples)

两组实验为什么会出现连续五个完全相同的数？用图注里的方法，能复算出图中的 P 值吗？PaperCheck 把这些问题定位到论文页码、图像区域和工作表单元格，让读者可以自己核对。

[![PaperCheck 数据质量分析课程作品，点击获取 96 秒演示](docs/cover.png)](https://raw.githubusercontent.com/HangLee21/Paper-Check/main/docs/demo.mp4)

**[观看或下载演示视频 · 1 分 36 秒](https://raw.githubusercontent.com/HangLee21/Paper-Check/main/docs/demo.mp4)**　／　[下载项目 ZIP](https://github.com/HangLee21/Paper-Check/archive/refs/heads/main.zip)　／　[使用与算法说明](docs/guide.md)

## 课堂上直接看

打开[在线工作台](https://hanglee21.github.io/Paper-Check/)，点击「试用真实数据」即可重算图 5e 的重复数列。也可以用自己的 PDF、CSV、TSV、JSON、XLSX 或两张图片。在线版在当前浏览器中处理文件，可打印或保存结果。原文联网检索、跨文件局部条带搜索、OCR 与期刊附表联合核查请使用下方的本机完整版。

无需安装 Python。点击单页简报即可在 GitHub 预览。现场网络不稳定时，提前下载 ZIP 并解压，双击 `docs/demo.mp4` 或 `static/demos/` 中的 HTML。演示可离线播放，用 **← →** 翻页，在第二页用 **↑ ↓** 切换线索。

| 案例 | 课堂上看什么 | 材料 |
| --- | --- | --- |
| Cancer Cell · 癌症外泌体 | 对照论文第 23 页和专利第 103 页，比较条带位置与标注 | [单页简报](static/demos/melo-onepage.pdf) · [下载演示](https://raw.githubusercontent.com/HangLee21/Paper-Check/main/static/demos/melo-slides.html) |
| Nature · 植物免疫 | 回到扩展图 9l 的表格，观察分析单位如何影响统计结果 | [单页简报](static/demos/nature-onepage.pdf) · [下载演示](https://raw.githubusercontent.com/HangLee21/Paper-Check/main/static/demos/nature-slides.html) |
| Nature · 饮食、微生物与免疫治疗 | 视频中的图 5e 重复数列、肿瘤生长轨迹和图 4c 的 P 值 | [视频](https://raw.githubusercontent.com/HangLee21/Paper-Check/main/docs/demo.mp4) · [作图表来源](case/linked/s41586-026-10750-x/links.json) |

**如何读结果**　相似条带、重复数据和复算差异是核查起点。先核对共用对照、数据精度和统计假设，再讨论可能的原因。单凭这些结果无法判断作者动机。

## 在自己的电脑上运行

使用 Python 3.11。在解压后的项目根目录打开终端，首次运行先安装依赖。

```bash
python -m pip install -r requirements.txt
python app.py --open
```

Windows 下装好依赖后，也可双击 **启动 PaperCheck.cmd**。浏览器打开 [本机工作台](http://127.0.0.1:5178/)，结束时在终端按 Ctrl+C。前端和本地检索模型已包含在项目中，无需 Node.js 或 API 密钥。

1. **导入**　上传论文 PDF，可附带 Excel、CSV 或对照 PDF。也可以单独分析图片和数据表。
2. **核查**　图像证据显示匹配区域。数据证据展示重复数列、精度、方差和统计复算结果。论文问答可定位相关原文。
3. **导出**　从核查报告保存单页简报或离线演示。报告中的图表估读值与原始测量值应分开解读。

想先试一次真实的 PDF 分析，可以上传仓库中的 [PLOS Medicine 开放论文](case/ioannidis.pdf)，查看表 4 的复算结果。这份论文用于测试，与上面的三项课堂案例分开。

## 数据来源与复现

首页的「直接演示」打开预先生成的快照。公开仓库不附课程手册、三篇案例的原文全文或 Nature 工作簿。可自行取得有权使用的资料后上传，再运行分析。

- [Cancer Cell 作者稿](https://pmc.ncbi.nlm.nih.gov/articles/PMC4254633/) 可保存为 `case/nihms631122.pdf`。刷新首页后点击对应卡片，程序会同时载入配套的[专利](https://patents.google.com/patent/WO2015085096A1/en)和 [GSE60716](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE60716) 表达矩阵。专利由项目预先指定。
- [Nature 植物免疫](https://doi.org/10.1038/s41586-026-11259-z) 和 [Nature 免疫治疗](https://doi.org/10.1038/s41586-026-10750-x) 使用两套不同的数据。上传含 DOI 的论文，启用联网后程序会尝试读取期刊公开的 Source Data。离线时可将原名工作簿放到 `case/linked/<文章编号>/` 下，与对应的 `links.json` 放在一起。
- 上传的 PDF 在本机解析。开启联网查找后会发送 GEO 编号或文章 DOI。使用链接导入时会访问指定来源。

## 开发与验证

```bash
python -m unittest discover -s tests
node tests/postcheck.test.js
```

第二条命令运行可选的 JavaScript 测试。浏览器版由 GitHub Pages 发布 main 分支的 `docs/` 目录。[在线版维护说明](docs/web.md) 记录了依赖、分析范围与本地预览步骤。依赖本地作者稿、XML 或期刊工作簿的测试会在缺少材料时跳过。前端开发可在 `frontend/` 下执行 `npm ci` 和 `npm run build`。

[跨文件图像检索验证](evaluation/验证说明.md) · [两篇案例进阶筛查](evaluation/两篇案例进阶筛查.md) · [检索模型来源及许可](models/NOTICE.md) · [前端第三方许可](static/THIRD-PARTY.txt)

PLOS Medicine 测试论文由 John P. A. Ioannidis 撰写，© 2005 John P. A. Ioannidis，按 [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/) 提供[未修改的原版](https://doi.org/10.1371/journal.pmed.0020124)。各论文、数据与第三方组件的来源及适用许可见对应链接。
