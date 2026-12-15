from pathlib import Path
p=Path("static/index.html")
s=p.read_text(encoding="utf-8-sig")
s=s[:s.index("<header>")]+"""<body>
<aside>
<div id="brand"><svg width="37" height="37" viewBox="0 0 40 40"><path d="M4 7 20 1 36 7 20 13Z M4 14 20 20 36 14V21L20 27 4 21Z M4 27 20 33 36 27V32L20 39 4 32Z" fill="currentColor"/></svg>PaperCheck</div>
<div class="eyebrow">WORKSPACE</div>
<div id="menu"></div>
<div class="eyebrow">CASE STUDY</div>
<button id="caseNav" onclick="showPage('case')"><i data-icon="book"></i>Melo et al. <em>2014</em></button>
<div class="bottom"><i data-icon="shield"></i><div>本机分析<small>PaperCheck　v0.3</small></div></div>
</aside>
<main>
<div class="topbar"><b id="crumb">研究工作台</b><span class="grow"></span><button id="topUpload"><i data-icon="plus"></i>导入文件</button><button id="help"><i data-icon="help"></i>使用指南</button></div>
<dialog id="guide"><button onclick="this.parentElement.close()" style="float:right">关闭</button><h2>使用指南</h2><p>导入 PDF 后，选择候选图片放入 A、B，或将表格送入统计分析。图表名称和单位请回到原文核对。支持 PNG、JPEG、CSV、TSV、XLSX 以及 JSON 对象数组。</p><p>单个请求最多 48 MB，链接下载最多 32 MB。链接访问公网，模型推理和文件分析在本机完成。刷新前请导出。无 OCR，扫描件和矢量图可在整页浏览里手动框选。</p><p>统计异常、相似图像和语义检索结果都需要人工复核。数值数据和统计量的演示样例均为模拟数据。</p></dialog>
<div id="home">
<div id="hero"><canvas id="wave"></canvas><div class="heroText">
<div class="kicker"><span></span> RESEARCH INTEGRITY LAB</div>
<h1>论文数据核查</h1>
<p>从实验图像到统计结果，逐项追溯研究证据。</p>
""" + s[s.index('<section id="intake">'):s.index('<div id="notice"')].replace('↑　选择文件或拖放到这里','<i data-icon="upload"></i>导入文件').replace('<span>PDF · PNG · JPG · CSV · TSV · XLSX · JSON</span>','').replace('<form','<button id="linkMode"><i data-icon="link"></i>粘贴链接</button><form hidden').replace('本地文件留在本机。读取链接会访问目标站点，网页需提供公开 PDF。','或拖放 PDF、图片、CSV、Excel 等文件至此') + """
</div></div>
<div class="sectionTitle"><h2>核查工具</h2><span>ANALYSIS TOOLS</span></div>
<div id="launchers"></div>
<div class="sectionTitle"><h2>内置案例</h2><span>CASE STUDY</span></div>
<div class="featured"><div class="cover"><canvas id="cell"></canvas><b>Cancer Cell</b></div>
<div class="caseLine"><div class="caseMeta">Cancer Cell　 /　 2014　 <mark>图像复核</mark></div>
<h2>癌细胞外泌体研究中的条带复用争议</h2><p>Melo et al.　·　Figure 3A　·　Dicer / CD9</p></div>
<button onclick="showPage('case')">打开案例 <i data-icon="arrow"></i></button></div>
</div>
""" +s[s.index('<div id="notice"'):]
s=s.replace('<div class="row" id="tabs">','<div hidden id="tabs">').replace('<section id="images">','<section id="images" hidden>').replace('<footer>PaperCheck　/　v0.2',"""
<section id="case" hidden>
<div class="titleLine">CANCER CELL　 /　 VOL. 26　 /　 2014</div>
<h1>癌细胞外泌体研究中的条带复用争议</h1>
<p class="paperTitle">Cancer Exosomes Perform Cell-Independent MicroRNA Biogenesis and Promote Tumorigenesis</p>
<p>Sonia A. Melo et al.　·　707–721　·　<a href="https://doi.org/10.1016/j.ccell.2014.09.005" target="_blank">论文 DOI ↗</a>　 <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC4254633/" target="_blank">PMC 原文 ↗</a>　 <a href="https://pubmed.ncbi.nlm.nih.gov/40930611/" target="_blank">期刊关注声明 ↗</a></p>
<div class="caseGrid">
<article><h2>Figure 3A　·　实验图版</h2><p>来自课程材料第 2 页，红框为课程标注。</p><canvas id="fig3"></canvas><a href="/case" target="_blank">打开四页课程材料 ↗</a></article>
<article><div class="titleLine">REVIEW QUESTION</div><h2>Dicer 与 CD9 是否出现重复条带？</h2>
<p>2025 年期刊关注声明提到，Dicer 最后六条泳道被指由同图 CD9 条带翻转、重标而来。机构建议撤稿，部分作者持异议。</p>
<p>先检查预选区域，再调整框选位置。对照图注核实样本和实验条件，区分共用对照与不同标注下的图像复用。</p>
<button id="caseRun" class="primary">运行图 3A 比对　→</button> <button id="caseRead">AI 研读图注</button>
<p>原始实验记录未提供。压缩、标注与手工选区均会影响得分。此案例不含实验原始数值。</p></article>
</div></section>
<section id="checks" hidden>
<div class="row"><h1>统计复算</h1><button id="saveChecks">导出本次记录</button></div>
<p>初始值为教学模拟。请保留原文小数位，修改后重新计算。</p>
<div class="grid">
<article><h2>GRIM 均值核验</h2><p>适用于完整、等权的整数评分。平均多道题时填写每人题项数。</p>
<form id="grim" class="fields"><label>样本量 n<input name="n" value="23" required></label><label>报告均值<input name="mean" value="3.21" required></label><label>题项数<input name="items" value="1" required></label><button class="primary">检查相容性</button></form><div class="answer"></div></article>
<article><h2>P 值复算</h2><p>t、z 和 r 可选单双尾。F 和 χ² 按右尾计算。r 适用于 Pearson 检验。</p>
<form id="test" class="fields"><label>统计量<select name="kind"><option>t</option><option>F</option><option value="chi">χ²</option><option>r</option><option>z</option></select></label><label>报告值<input name="value" value="2.36"></label><label>自由度<input name="df" value="28"></label><label>分母自由度<input name="df2" value="20"></label><label>方向<select name="tail"><option value="two">双尾</option><option value="left">左尾</option><option value="right">右尾</option></select></label><label>关系<select name="op"><option>=</option><option>&lt;</option><option>&gt;</option><option>≤</option><option>≥</option></select></label><label>报告 P 值<input name="p" value=".01"></label><button class="primary">复算 P 值</button></form><div class="answer"></div></article>
</div>
<article><h2>扫描已报告的统计量</h2><p>支持 t(28) = 2.36, p = .01 等常见格式。默认双尾或右尾，不处理多重校正。残缺公式可能漏检。</p>
<textarea id="scanText">t(28) = 2.36, p = .01; F(2, 30) = 4.12, p &lt; .05</textarea>
<button id="scanBtn" class="primary">扫描并复算</button> <button id="fromPDF">读取选中 PDF</button><div id="scanResult"></div></article>
<div id="log"></div></section>
<section id="ai" hidden><h1>AI 证据研读</h1><p>本机 MiniLM 语义检索结合关键词，从英文图注或正文中定位实验条件。仅展示原句，不推断动机。</p>
<article><div class="row"><h2 id="passageTitle">图注或正文</h2><button id="usePDF">读取选中 PDF</button><button id="useCaption">案例图注</button></div>
<textarea id="passages" placeholder="粘贴英文图注或相邻实验段落"></textarea>
<div class="row"><input id="query" placeholder="可选英文问题，例如 Which proteins served as controls?"><button id="ask" class="primary">检索原文</button></div>
<p>最多处理前 90 个有效片段，每段最多 650 字符。相似度反映文本相关性，不能证明图像复用。未检出时仍需查阅原文。</p></article><div id="evidence"></div></section>
<footer>PaperCheck　/　v0.3""")
s=s.replace('<div class="row"><label><input type="checkbox" id="digits">','<label><input type="checkbox" id="independent"> 已确认各列属于独立、同量纲组，启用方差检验</label><div class="row"><label><input type="checkbox" id="digits">')
s=s.replace('</html>','<script src="/static/lab.js"></script></body></html>')
p.write_text(s,encoding='utf8')

