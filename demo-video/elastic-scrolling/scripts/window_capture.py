"""Window capture and composition helpers for the elastic scrolling demo."""
import ctypes, importlib.util, os
from ctypes import wintypes
from pathlib import Path
spec = importlib.util.spec_from_file_location('dw', Path(__file__).resolve().parents[3] / 'apps/installer/scripts/dev-window.py')
dw = importlib.util.module_from_spec(spec); spec.loader.exec_module(dw)
from PIL import Image, ImageDraw, ImageFilter, ImageFont
ASSETS = Path(__file__).resolve().parents[1] / 'assets'
W, H = 1920, 1080
MAIN_CROP = 760          # visible width of the browser window (sidebar and the page's edge)
GAP = 60
dw.u.GetClientRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
dw.u.ClientToScreen.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)]

def client(h):
    r = wintypes.RECT(); dw.u.GetClientRect(h, ctypes.byref(r)); p = wintypes.POINT(0, 0); dw.u.ClientToScreen(h, ctypes.byref(p))
    return p.x, p.y, r.right, r.bottom

def grab_client(h, width=None):
    im, (wx, wy) = dw.grab(h)
    cx, cy, cw, ch = client(h)
    return im.convert('RGB').crop((cx-wx, cy-wy, cx-wx+(width or cw), cy-wy+ch))

def shadow(size, radius=10, blur=22, alpha=110):
    w, h = size; pad = blur*2
    m = Image.new('L', (w+pad*2, h+pad*2), 0); ImageDraw.Draw(m).rounded_rectangle((pad, pad+8, pad+w, pad+h+8), radius, fill=alpha)
    return m.filter(ImageFilter.GaussianBlur(blur)), pad

def rounded(size, radius=10):
    m = Image.new('L', size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0]-1, size[1]-1), radius, fill=255); return m

wall = Image.open(ASSETS / 'wallpaper.jpg').convert('RGB')
s = max(W/wall.width, H/wall.height); wall = wall.resize((int(wall.width*s)+1, int(wall.height*s)+1)).crop((0, 0, W, H)).filter(ImageFilter.GaussianBlur(8))
cursor = Image.open(ASSETS / 'cursor.png').convert('RGBA')
font = ImageFont.truetype(str(Path(os.environ['WINDIR']) / 'Fonts/segoeuib.ttf'), 28)

def caption_img(text):
    tw = font.getbbox(text)[2]; w, h = tw + 64, 64
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, w-1, h-1), 32, fill=(20, 20, 24, 200)); d.text((32, 13), text, font=font, fill=(255, 255, 255, 255))
    return im
