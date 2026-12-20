import base64,glob,subprocess,io
js=subprocess.check_output(['node_modules/.bin/esbuild','main.js','--bundle','--minify']).decode()
html=open('base.html').read().replace('LOGODATA',base64.b64encode(open('logo.webp','rb').read()).decode())
for n,w in [('REGULAR',400),('BOLD',700),('EXTRABOLD',800)]:
 o=io.BytesIO(open(glob.glob('../font/*-'+n+'*.TTF')[0],'rb').read())
 html=html.replace('/*font*/','@font-face{font-family:v;font-weight:'+str(w)+';src:url(data:font/ttf;base64,'+base64.b64encode(o.getvalue()).decode()+')}/*font*/')
open('index.html','w').write(html.replace('CODEDATA',js))
