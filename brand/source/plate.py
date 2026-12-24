HEAD="M10.2 3h11.6a5 5 0 0 1 3.4 1.35A16 16 0 0 1 30 16a16 16 0 0 1-4.8 11.65A5 5 0 0 1 21.8 29H10.2a5 5 0 0 1-3.4-1.35A16 16 0 0 1 2 16 16 16 0 0 1 6.8 4.35 5 5 0 0 1 10.2 3Z"
def holes(cx=512,cy=512,k=1.0,rx=26):
    """The three openings of a US outlet: the left one is taller, the ground is a rounded D."""
    w=84*k; L=252*k; R=212*k; dx=132*k; y=cy-86*k; g=78*k; gy=cy+112*k
    r=lambda x,h:f"M{x-w/2+rx*k} {y-h/2}h{w-2*rx*k}a{rx*k} {rx*k} 0 0 1 {rx*k} {rx*k}v{h-2*rx*k}a{rx*k} {rx*k} 0 0 1-{rx*k} {rx*k}h-{w-2*rx*k}a{rx*k} {rx*k} 0 0 1-{rx*k}-{rx*k}v-{h-2*rx*k}a{rx*k} {rx*k} 0 0 1 {rx*k}-{rx*k}Z"
    c=22*k
    d=f"M{cx-g+c} {gy}h{2*g-2*c}a{c} {c} 0 0 1 {c} {c}v{34*k}a{g} {g} 0 0 1-{2*g} 0v-{34*k}a{c} {c} 0 0 1 {c}-{c}Z"
    return r(cx-dx,L)+r(cx+dx,R)+d
SQ="M320 0H704C812 0 878 0 936 28 978 48 1004 86 1015 134 1024 180 1024 236 1024 320V704C1024 788 1024 844 1015 890 1004 938 978 976 936 996 878 1024 812 1024 704 1024H320C212 1024 146 1024 88 996 46 976 20 938 9 890 0 844 0 788 0 704V320C0 236 0 180 9 134 20 86 46 48 88 28 146 0 212 0 320 0Z"
def wrap(body,s,i): return f'<svg viewBox="0 0 1024 1024" width="{s}" height="{s}">{body.replace("ID",i)}</svg>'
face=lambda k,extra:f'<path transform="translate(512 512) scale({k}) translate(-16 -16)" d="{HEAD}" {extra}/>'
A={}
A['Live']='''<defs><linearGradient id="IDa" x2="0" y2="1"><stop stop-color="#33343a"/><stop offset="1" stop-color="#101013"/></linearGradient><linearGradient id="IDb" x2="0" y2="1"><stop stop-color="#3c3d44"/><stop offset=".5" stop-color="#26272c"/><stop offset="1" stop-color="#1b1c20"/></linearGradient><linearGradient id="IDr" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".38"/><stop offset=".4" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient><linearGradient id="IDg" x2="0" y2="1"><stop stop-color="#49bfe9"/><stop offset=".45" stop-color="#a5e8ff"/><stop offset="1" stop-color="#e9fbff"/></linearGradient><filter id="IDs" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dy="22" stdDeviation="26" flood-color="#000" flood-opacity=".6"/></filter><filter id="IDh" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="34"/></filter><clipPath id="IDc"><path d="'''+SQ+'''"/></clipPath></defs><g clip-path="url(#IDc)"><path d="'''+SQ+'''" fill="url(#IDa)"/>'''+face(27.5,'fill="url(#IDb)" filter="url(#IDs)"')+face(27.3,'fill="none" stroke="url(#IDr)" stroke-width=".28"')+'<path d="'+holes(k=1.3)+'" fill="#7dd8fb" opacity=".55" filter="url(#IDh)"/><path d="'+holes(k=1.3)+'" fill="url(#IDg)"/><path d="'+holes(k=1.3)+'" fill="none" stroke="#08222d" stroke-opacity=".55" stroke-width="6"/><path d="'+SQ+'" fill="none" stroke="url(#IDr)" stroke-width="10"/></g>'
A['Porcelain']='''<defs><linearGradient id="IDa" x2="0" y2="1"><stop stop-color="#2d2e34"/><stop offset="1" stop-color="#121215"/></linearGradient><radialGradient id="IDb" cx=".38" cy=".18" r="1"><stop stop-color="#ffffff"/><stop offset=".55" stop-color="#ececf0"/><stop offset="1" stop-color="#b9bac4"/></radialGradient><linearGradient id="IDr" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#8b8c97"/></linearGradient><linearGradient id="IDg" x2="0" y2="1"><stop stop-color="#050506"/><stop offset="1" stop-color="#2a2b31"/></linearGradient><filter id="IDs" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dy="30" stdDeviation="30" flood-color="#000" flood-opacity=".65"/></filter><clipPath id="IDc"><path d="'''+SQ+'''"/></clipPath></defs><g clip-path="url(#IDc)"><path d="'''+SQ+'''" fill="url(#IDa)"/>'''+face(27.5,'fill="url(#IDb)" filter="url(#IDs)"')+face(27.1,'fill="none" stroke="url(#IDr)" stroke-width=".45"')+'<path transform="translate(0 7)" d="'+holes(k=1.3)+'" fill="#fff"/><path d="'+holes(k=1.3)+'" fill="url(#IDg)"/></g>'
A['Cut']='<path d="'+SQ+'" fill="#f4f4f6"/><path d="'+holes(cy=512,k=1.7,rx=20)+'" fill="#0f0f11"/>'
def glyph(col,cx=512,cy=512,k=1.0):
    # The same three openings as solid shapes, flush on one grid: two bars of different height over a half circle.
    u=150*k; x0=cx-2.0*u; 
    return f'<g fill="{col}"><path d="M{cx-1.75*u} {cy-2.0*u}h{1.45*u}v{2.05*u}h-{1.45*u}Z"/><path d="M{cx+.3*u} {cy-1.3*u}h{1.45*u}v{1.35*u}h-{1.45*u}Z"/><path d="M{cx-1.75*u} {cy+.35*u}h{3.5*u}a{1.75*u} {1.65*u} 0 0 1-{3.5*u} 0Z"/></g>'
WHY={'Live':'Dark metal, with the power on','Porcelain':'A real wall outlet','Cut':'Flat: only the three openings','Block':'The openings as solid blocks'}
# Flat, one color, for small sizes
def flat(n,s):
    if n=='Cut': b=f'<path fill-rule="evenodd" d="{SQ}{holes(cy=512,k=1.7,rx=20)}"/>'
    elif n=='Live': return f'<svg viewBox="0 0 1024 1024" width="{s}" height="{s}"><path d="{SQ}" fill="#17181c"/><path d="{SQ}" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="40"/><path d="{holes(k=1.75)}" fill="#8fe0ff"/></svg>'
    else: b=f'<mask id="f{n}{s}" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><rect width="1024" height="1024" fill="#fff"/><path d="{holes(k=1.6)}" fill="#000"/></mask><g mask="url(#f{n}{s})">{face(33,"")}</g>'
    return f'<svg viewBox="0 0 1024 1024" width="{s}" height="{s}" fill="currentColor">{b}</svg>'
from outlet import CSS
if __name__=='__main__':
    col=lambda i,n:f'''<section><h2><i>{"ABCD"[i]}</i>{n}</h2><p>{WHY[n]}</p><div class="big" style="height:330px;background:#0b0b0c">{wrap(A[n],240,"g"+str(i))}</div>
    <div class="row" style="justify-content:flex-start;gap:16px;align-items:center">{wrap(A[n],76,"h"+str(i))}{wrap(A[n],48,"j"+str(i))}{wrap(A[n],32,"k"+str(i))}</div>
    <div class="side">{flat(n,20)}Agent Tools</div><div class="tab d">{flat(n,16)}<span>Approvals</span></div><div class="tab l">{flat(n,16)}<span>Approvals</span></div></section>'''
    open('plate.html','w').write(CSS.replace('repeat(4,1fr)','repeat(3,1fr)')+''.join(col(i,n) for i,n in enumerate(A)))
