"""Package the tested x64 executable and user instructions for the website."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib

base = Path(__file__).resolve().parent
binary = (base / 'MadMovieRecorder.exe').read_bytes()
assert binary.startswith(b'MZ')
offset = int.from_bytes(binary[60:64], 'little')
assert binary[offset:offset+6] == b'PE\0\0\x64\x86'
archive = base.parent / 'public' / 'MadMovieRecorder-0_1_0-x64.zip'
with ZipFile(archive, 'w', ZIP_DEFLATED, compresslevel=9) as z:
    z.writestr('MadMovieRecorder.exe', binary)
    z.writestr('README.txt', (base / 'README.md').read_text(encoding='utf8').encode('utf-8-sig'))
with ZipFile(archive) as z:
    assert not z.testzip()
    assert z.read('MadMovieRecorder.exe') == binary
print(archive.name, archive.stat().st_size, hashlib.sha256(archive.read_bytes()).hexdigest())
