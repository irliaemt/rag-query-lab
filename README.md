# 知页 · 文档检索和抽取式问答

[在线使用](https://irliaemt.github.io/rag-query-lab/) · [原项目工程](gc-qa-rag/) · [浏览器检索实现](app.js)

选择文字版 PDF、DOCX、UTF-8 TXT 或 Markdown，输入文档中的关键词或问题，点击引用可查看页码或非空段落和相邻原文。文件在本页内存中保存，刷新清空。可载入差旅示例直接体验。每份最多 15 MB，不支持扫描件 OCR。

本地运行：在仓库根目录执行 `python -m http.server 8000 --bind 127.0.0.1`，打开 http://127.0.0.1:8000/ 。浏览器需支持 PDF.js 4 的模块和 Worker。vendor 包含 PDF.js 4.10.38 和 fflate 0.8.2，附许可证。

公开页面将上游 chunk.py 的分组与短尾合并规则移植至浏览器，并参考 search.py 实现按句子匹配和分组上下文排序的 RRF 融合、去重和引用。候选来自字词匹配，取前 40 条重排。问答最多摘录三句，检索最多显示二十条。词义相近但表达不同可能漏检，相关段落也可能无法回答问题。公开站点不连接大模型、Qdrant 或用户数据库。下方为原 Python 工程和独立优化实验。

# 科研资料问答 · gc-qa-rag 源码与检索实验

[打开工程](gc-qa-rag/) · [上游运行说明](gc-qa-rag/README.md) · [网页实验](https://irliaemt.github.io/rag-query-lab/)

## 源码阅读顺序

1. [资料处理](gc-qa-rag/sources/gc-qa-rag-etl/etlapp/etl/flow.py) 与 [文档生成 QA](gc-qa-rag/sources/gc-qa-rag-etl/etlapp/etl/etl_doc/generate.py)
2. [向量入库](gc-qa-rag/sources/gc-qa-rag-etl/etlapp/ved/initialize_doc.py)
3. [FastAPI 入口](gc-qa-rag/sources/gc-qa-rag-server/ragapp/server.py) 与 [四路检索](gc-qa-rag/sources/gc-qa-rag-server/ragapp/services/search.py)
4. [前端](gc-qa-rag/sources/gc-qa-rag-frontend/) 与 [评测工具](gc-qa-rag/tools/)

工程目录保留上游检索逻辑，根目录的 search.py 是单独的优化实验。运行服务前在 ETL 和 server 目录分别根据 env.example 创建 .env，将对应 .config.*.json.example 复制为去掉 .example 的配置文件并填写本地参数。原环境文件未上传，配置模板的字符串已清空。请勿提交实际配置。网页运行浏览器版。

## RAG 多集合检索优化实验

一次提问要查产品文档、论坛问答、教程和通用资料。原实现每查一个集合都重新计算同一查询的向量。这里将向量计算移到集合循环外，仅在单次请求内复用，不跨用户缓存。

## 运行
在本目录执行 `python demo.py`，只需 Python 3.10+。打开 upstream.py 与 search.py 对比，搜索 pair=pair 即可找到修改位置。

| 离线场景 | 原版 | 修改版 |
|---|---:|---:|
| 两个问题各查四个集合，向量函数调用次数 | 8 | 2 |
| 集合查询次数 | 8 | 8 |

演示用 Python AST 选取本仓库两个文件的函数和集合映射，以测试替身代替外部模型、日志和 Qdrant。检查每个问题的调用次数、集合与四个索引字段、集合内去重。未测真实耗时、召回率和向量服务计费。仅当多个集合共用相同向量配置时适用。

## 集成与边界
以修改版替换上游 sources/gc-qa-rag-server/ragapp/services/search.py。单集合调用仍能自己计算向量。向量服务异常或稠密向量为空时整次查询失败，调用方需处理错误。此前异常可能被各集合捕获并返回空列表。上线前还需测试网络故障和真实数据库结果。

## 来源
[GrapeCity / gc-qa-rag](https://gitee.com/grape-city-ai/gc-qa-rag) 快照 756289d3fd3b90a9048242372a4c2f9eaf0d0da4，保留 MIT 许可。upstream.py 为原检索模块。修改版及离线实验由 AI 辅助编写。
