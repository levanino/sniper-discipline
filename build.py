# Builds dist/sniper-discipline.html: one self-contained file (CSS + JS inlined).
import pathlib, sys
root = pathlib.Path(__file__).parent
html = (root/'index.html').read_text()
html = html.replace('<link rel="stylesheet" href="styles.css">', '<style>\n' + (root/'styles.css').read_text() + '\n</style>')
html = html.replace('<script src="core.js"></script>', '<script>\n' + (root/'core.js').read_text() + '\n</script>')
html = html.replace('<script src="app.js"></script>', '<script>\n' + (root/'app.js').read_text() + '\n</script>')
html = html.replace('<script src="locale.js"></script>', '<script>\n' + (root/'locale.js').read_text() + '\n</script>')
import re
html = re.sub(r'  <link rel="(manifest|apple-touch-icon)"[^>]*>\n', '', html)
out = root/'dist'/'focus.html'; out.parent.mkdir(exist_ok=True); out.write_text(html)
print(out, len(html))
