"""Offline regression check. No network calls or real vector scores."""
import ast
from pathlib import Path
from types import SimpleNamespace as Obj

def run(path, expected):
    tree = ast.parse(Path(path).read_text(encoding="utf-8"))
    tree.body = [node for node in tree.body if isinstance(node, ast.FunctionDef)
                 or (isinstance(node, ast.Assign) and node.targets[0].id == "collection_name_map")]
    calls, requests, errors = [], [], []
    def encode(inputs):
        calls.append(inputs)
        return Obj(status_code=200, output={"embeddings": [
            {"embedding": [1.0], "sparse_embedding": [{"index": 3, "value": 0.7}]}]})
    def query_points(collection_name, prefetch, **kwargs):
        requests.append((collection_name, [p.using for p in prefetch]))
        payload = dict(file_index=1, group_index=0, question_index=0)
        return Obj(points=[Obj(payload=payload.copy(), score=1) for _ in range(2)])
    env = dict(List=list, QdrantClient=object, HTTPStatus=Obj(OK=200), create_embedding=encode,
               logger=Obj(error=errors.append),
               models=Obj(Prefetch=Obj, SparseVector=Obj, FusionQuery=Obj, Fusion=Obj(RRF="rrf")))
    exec(compile(tree, str(path), "exec"), env)
    for question in ["如何导出报表", "如何重置密码"]:
        hits = env["search_sementic_hybrid"](Obj(query_points=query_points), question, "wyn")
        assert len(hits) == 4 and not errors, errors
        assert calls.count([question]) == expected
    assert len(requests) == 8 and all(len(set(fields)) == 4 for _, fields in requests)
    print(path, "2 queries | embedding calls:", len(calls), "| collection searches:",len(requests))
    return requests
base = Path(__file__).parent
before = run(base / "upstream.py", 4)
after = run(base / "search.py", 1)
assert before == after
print("PASS: same collections and retrieval fields; per-collection duplicates removed")
