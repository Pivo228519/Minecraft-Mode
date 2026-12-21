#!/usr/bin/env python3
import os, struct, zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SIZE = 16
T = (0,0,0,0)
def png(path, rows):
    raw = b"".join(b"\x00" + bytes(c for px in row for c in px) for row in rows)
    def chunk(tag,data):
        return struct.pack(">I",len(data))+tag+data+struct.pack(">I",zlib.crc32(tag+data)&0xffffffff)
    out = b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",SIZE,SIZE,8,6,0,0,0))+chunk(b"IDAT",zlib.compress(raw,9))+chunk(b"IEND",b"")
    os.makedirs(os.path.dirname(path),exist_ok=True)
    open(path,"wb").write(out)

def fill(charmap, colors):
    rows=[]
    for line in charmap:
        row=[]
        for ch in line.ljust(SIZE,".")[:SIZE]:
            c=colors.get(ch,T)
            row.append(c if len(c)==4 else c+(255,))
        rows.append(row)
    return rows

icons = {
 "nd_weather_radar": ([
  "....BBBBBBBB....",
  "...BWWWWWWWWB...",
  "..BWWRRRRRRWWB..",
  "..BWR......RWB..",
  "..BWR..GG..RWB..",
  "..BWR..GG..RWB..",
  "..BWR......RWB..",
  "..BWWRRRRRRWWB..",
  "...BWWWWWWWWB...",
  "....BBBBBBBB....",
  "......KKKK......",
  "......KKKK......",
  "....KKKKKKKK....",
  "................",
  "................",
  "................",
 ], {"B":(40,40,50),"W":(220,220,230),"R":(220,60,60),"G":(60,200,80),"K":(30,30,40)}),
 "nd_anemometer": ([
  ".......KK.......",
  "......KWWK......",
  ".....KWWWWK.....",
  "....KWWWWWWK....",
  "...KWWWWWWWWK...",
  "..KWWWWWWWWWWK..",
  "..KWWWWRRRRWWK..",
  "..KWWWRRRRRWWK..",
  "..KWWWWRRRRWWK..",
  "..KWWWWWWWWWWK..",
  "...KWWWWWWWWK...",
  "....KWWWWWWK....",
  ".....KWWWWK.....",
  "......KWWK......",
  ".......KK.......",
  "................",
 ], {"K":(30,30,40),"W":(230,230,240),"R":(220,60,60)}),
 "nd_barometer": ([
  "....BBBBBBBB....",
  "...BWWWWWWWWB...",
  "..BWW......WWB..",
  "..BW..RRRR..WB..",
  "..BW..R..R..WB..",
  "..BW..R..R..WB..",
  "..BW..RRRR..WB..",
  "..BWW......WWB..",
  "...BWWWWWWWWB...",
  "....BBBBBBBB....",
  "......KKKK......",
  "......KKKK......",
  "....KKKKKKKK....",
  "................",
  "................",
  "................",
 ], {"B":(40,40,50),"W":(220,220,230),"R":(40,80,200),"K":(30,30,40)}),
 "nd_thermometer": ([
  "......WWWW......",
  "......WRRW......",
  "......WRRW......",
  "......WRRW......",
  "......WRRW......",
  "......WRRW......",
  "......WRRW......",
  "......WRRW......",
  "......WWWW......",
  ".....WWRRWW.....",
  "....WWRRRRWW....",
  "...WWRRRRRRWW...",
  "...WWRRRRRRWW...",
  "....WWRRRRWW....",
  ".....WWRRWW.....",
  "......WWWW......",
 ], {"W":(220,220,230),"R":(220,60,60)}),
 "nd_hygrometer": ([
  "....BBBBBBBB....",
  "...BWWWWWWWWB...",
  "..BWW..BB..WWB..",
  "..BW..BWWB..WB..",
  "..BW.BWWWWB.WB..",
  "..BW.BWWWWB.WB..",
  "..BW..BWWB..WB..",
  "..BWW..BB..WWB..",
  "...BWWWWWWWWB...",
  "....BBBBBBBB....",
  "......KKKK......",
  "......KKKK......",
  "....KKKKKKKK....",
  "................",
  "................",
  "................",
 ], {"B":(40,40,50),"W":(220,220,230),"K":(30,30,40)}),
}

for name,(art,colors) in icons.items():
    path=os.path.join(ROOT,"NaturalDisasters_RP","textures","items",name+".png")
    png(path, fill(art,colors))
    print("written",path,os.path.getsize(path),"bytes")
# block textures reuse item icons
for name in ["nd_weather_radar","nd_anemometer","nd_barometer","nd_thermometer","nd_hygrometer"]:
    src=os.path.join(ROOT,"NaturalDisasters_RP","textures","items",name+".png")
    dst=os.path.join(ROOT,"NaturalDisasters_RP","textures","blocks",name+".png")
    os.makedirs(os.path.dirname(dst),exist_ok=True)
    open(dst,"wb").write(open(src,"rb").read())
    print("copied",dst)
