import json, os, re, sys
SRC = os.path.expandvars("$ORACLE_SRC") + "/packages/engine/src/verification/reliability-cases.ts"

def parse():
    txt = open(SRC, encoding="utf-8").read()
    # split into entries at "  {\n    id:"
    parts = re.split(r'\n  \{\n    id: "', txt)[1:]
    out = []
    for p in parts:
        e = {}
        e["id"] = re.match(r'([^"]+)"', p).group(1)
        def grab(key):
            m = re.search(r'\n    ' + key + r': "((?:[^"\\]|\\.)*)",', p)
            return m.group(1) if m else None
        e["title"] = grab("title")
        e["reference"] = grab("reference")
        m = re.search(r'\n    method: "([^"]+)"', p); e["method"] = m.group(1)
        m = re.search(r'\n    definition: (\{.*\}),\n', p); e["definition"] = json.loads(m.group(1))
        m = re.search(r'\n    options: (\{.*\}),\n', p); e["options"] = json.loads(m.group(1))
        m = re.search(r'\n    variables: (\[.*\]),\n', p); e["variables"] = json.loads(m.group(1))
        m = re.search(r'\n    correlations: (\[.*\]),\n', p); e["correlations"] = json.loads(m.group(1)) if m else None
        e["samples"] = int(re.search(r'\n    samples: (\d+),', p).group(1))
        e["seed"] = int(re.search(r'\n    seed: (\d+),', p).group(1))
        cm = re.search(r'\n    checks: \[(.*?)\n    \],', p, re.S).group(1)
        e["checks"] = [[a, float(b), c, float(d)] for a, b, c, d in re.findall(r'\["([^"]+)",([\d.]+),"([^"]+)",([\d.]+)\]', cm)]
        out.append(e)
    return out

if __name__ == "__main__":
    E = parse()
    json.dump(E, open("cases.json", "w"), ensure_ascii=False, indent=1)
    print("entries", len(E), "checks", sum(len(e["checks"]) for e in E))
    for e in E:
        d = e["definition"]
        geo = []
        if d.get("customSearchPlanes"): geo.append("plane=" + json.dumps(d["customSearchPlanes"]))
        if d.get("customSurfaces"): geo.append("polyline n=%d" % len(d["customSurfaces"][0]["points"]))
        print(e["id"], "|", e["method"], "| opts", e["options"], "| orient", d.get("orientation","ltr"), "| mats", [m["name"] for m in d["materials"]])
        print("   vars", [(v["material"], v["field"], v["sd"], v.get("distribution")) for v in e["variables"]], "corr", e["correlations"])
        print("   geo", geo, "| samples", e["samples"], "seed", e["seed"])
        for c in e["checks"]: print("   check", c)
