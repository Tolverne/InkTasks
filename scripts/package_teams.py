"""Generate a reproducible Teams ZIP without third-party Python dependencies."""
import argparse
import json
from pathlib import Path
import struct
import zlib
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "appPackage" / "manifest.json"

def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xffffffff)

def icon(size, outline):
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            u, v = (x+.5)/size, (y+.5)/size
            # White pen nib and baseline, with padding in the 32px outline.
            pen = .24 < u+v-0.68 < .44 and .18 < u < .78 and .18 < v < .78
            nib = .20 < u < .38 and .62 < v < .80 and u+v > .90
            baseline = .20 < u < .80 and .82 < v < .88
            mark = pen or nib or baseline
            row.extend((255,255,255,255) if mark else ((0,0,0,0) if outline else (80,82,140,255)))
        rows.append(bytes(row))
    header=struct.pack(">IIBBBBB",size,size,8,6,0,0,0)
    return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",header)+chunk(b"IDAT",zlib.compress(b"".join(rows),9))+chunk(b"IEND",b"")

def build(output):
    manifest=json.loads(MANIFEST.read_text(encoding="utf-8"))
    assert manifest["permissions"] == []
    assert "webApplicationInfo" not in manifest
    assert manifest["icons"]=={"outline":"outline.png","color":"color.png"}
    urls=[* [manifest["developer"][k] for k in ("websiteUrl","privacyUrl","termsOfUseUrl")],
          *[t[k] for t in manifest["staticTabs"] for k in ("contentUrl","websiteUrl")],
          *[t["configurationUrl"] for t in manifest["configurableTabs"]]]
    for url in urls:
        p=urlsplit(url)
        assert p.scheme=="https" and p.hostname in manifest["validDomains"]
    entries={"manifest.json":MANIFEST.read_bytes(),"color.png":icon(192,False),"outline.png":icon(32,True)}
    output.parent.mkdir(parents=True,exist_ok=True)
    with ZipFile(output,"w") as z:
        for name,content in entries.items():
            info=ZipInfo(name,date_time=(1980,1,1,0,0,0));info.compress_type=ZIP_DEFLATED
            z.writestr(info,content)
    with ZipFile(output) as z:
        assert set(z.namelist())==set(entries)
        assert z.testzip() is None
        for name,size in (("color.png",192),("outline.png",32)):
            assert struct.unpack(">II",z.read(name)[16:24])==(size,size)
    print(f"Created and checked {output}")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,default=ROOT/"dist"/"InkTasks.zip")
    build(parser.parse_args().output)
