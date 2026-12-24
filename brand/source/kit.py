import json,re,sys,http.server,threading,functools
from pathlib import Path
from plate import holes,SQ
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
K=Path('kit'); LIGHT,DARK='#f4f4f6','#0f0f11'
rnd=lambda d:re.sub(r'-?\d+\.\d+',lambda m:f'{float(m[0]):.1f}'.rstrip('0').rstrip('.'),d)
H=rnd(holes(cy=512,k=1.7,rx=20)); FULL='M0 0H1024V1024H0Z'
doc=lambda vb,b,x='':f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}"{x}>{b}</svg>\n'
one=lambda c,sq=SQ,h=H:f'<path fill="{c}" fill-rule="evenodd" d="{sq}{h}"/>'
two=lambda bg,fg,sq=SQ,h=H:f'<path fill="{bg}" d="{sq}"/><path fill="{fg}" d="{h}"/>'
# 16 px: every edge sits on a whole pixel
S16='M4 0h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4Z'; H16='M4 3h2v5H4ZM10 3h2v4h-2ZM6 10h4v1a2 2 0 0 1-4 0Z'
(K/'mark.svg').write_text(doc('0 0 1024 1024',one('currentColor')))
(K/'mark-16.svg').write_text(doc('0 0 16 16',f'<path fill="currentColor" fill-rule="evenodd" d="{S16}{H16}"/>'))
(K/'favicon.svg').write_text(doc('0 0 16 16',f'<style>.t{{fill:{DARK}}}.o{{fill:{LIGHT}}}@media(prefers-color-scheme:dark){{.t{{fill:{LIGHT}}}.o{{fill:{DARK}}}}}</style><path class="t" d="{S16}"/><path class="o" d="{H16}"/>'))
(K/'app-icon.svg').write_text(doc('0 0 1024 1024',two(LIGHT,DARK,FULL)))
(K/'app-icon-maskable.svg').write_text(doc('0 0 1024 1024',two(LIGHT,DARK,FULL,rnd(holes(cy=512,k=1.36,rx=20)))))
def word(size,x,y,text='Agent Tools',wght=600):
    f=word.f if hasattr(word,'f') else None
    if f is None:
        p=next(p for p in Path('../ds/fonts').iterdir() if 'inter' in p.name.lower() and 'ital' not in p.name.lower()); f=TTFont(p)
        if 'fvar' in f: f=instantiateVariableFont(f,{a.axisTag:(wght if a.axisTag=='wght' else a.defaultValue) for a in f['fvar'].axes})
        word.f=f
    gs,cm,s=f.getGlyphSet(),f.getBestCmap(),size/f['head'].unitsPerEm; d='';
    for ch in text:
        g=cm[ord(ch)]; pen=SVGPathPen(gs,lambda v:f'{v:.1f}'.rstrip('0').rstrip('.')); gs[g].draw(TransformPen(pen,(s,0,0,-s,x,y))); d+=pen.getCommands(); x+=gs[g].width*s-size*.012
    return d,x
d,w=word(560,1290,712)
(K/'logo.svg').write_text(doc(f'0 0 {w:.0f} 1024',one('currentColor')+f'<path fill="currentColor" d="{d}"/>'))
t,_=word(92,150,430); u,_=word(36,150,500,'One set of tools for every agent.')
(K/'link-preview.svg').write_text(doc('0 0 1200 630',f'<path fill="#09090a" d="M0 0H1200V630H0Z"/><g transform="translate(150 150) scale(.15625)">{two(LIGHT,DARK)}</g><path fill="{LIGHT}" d="{t}"/><path fill="#9a9aa3" d="{u}"/>'))
(K/'manifest.webmanifest').write_text(json.dumps({"name":"Agent Tools","short_name":"Agent Tools","start_url":"/","display":"standalone","background_color":"#09090a","theme_color":"#09090a","icons":[{"src":"/icon-192.png","sizes":"192x192","type":"image/png"},{"src":"/icon-512.png","sizes":"512x512","type":"image/png"},{"src":"/icon-maskable-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]},indent=2)+'\n')
from playwright.sync_api import sync_playwright
rounded=doc('0 0 1024 1024',two(LIGHT,DARK)); small=doc('0 0 16 16',f'<path fill="{LIGHT}" d="{S16}"/><path fill="{DARK}" d="{H16}"/>')
R=[('icon-192.png',rounded,192,192),('icon-512.png',rounded,512,512),('icon-maskable-512.png',(K/'app-icon-maskable.svg').read_text(),512,512),('apple-touch-icon.png',(K/'app-icon.svg').read_text(),180,180),('app-icon-1024.png',(K/'app-icon.svg').read_text(),1024,1024),('service-logo-512.png',(K/'app-icon.svg').read_text(),512,512),('service-logo-120.png',(K/'app-icon.svg').read_text(),120,120),('link-preview.png',(K/'link-preview.svg').read_text(),1200,630),('f16.png',small,16,16),('f32.png',small,32,32),('f48.png',small,48,48)]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--disable-background-networking'])
    for n,s,w_,h_ in R:
        pg=b.new_page(viewport={'width':w_,'height':h_}); pg.set_content('<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>'+s); pg.screenshot(path=str(K/n),omit_background=True); pg.close()
    b.close()
from PIL import Image
ims=[Image.open(K/f'f{s}.png').convert('RGBA') for s in (16,32,48)]; ims[2].save(K/'favicon.ico',sizes=[(16,16),(32,32),(48,48)],append_images=ims[:2])
for s in (16,32,48): (K/f'f{s}.png').unlink()
