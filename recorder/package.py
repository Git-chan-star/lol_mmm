"""Stage a Windows release without changing the deployed ZIP or the test binary."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from zipfile import ZipFile, ZIP_DEFLATED

base = Path(__file__).resolve().parent
exe = 'MadMovieRecorder.exe'


def sdk_tool():
    root = Path(os.environ['ProgramFiles(x86)']) / 'Windows Kits/10/bin'
    candidates = [p for p in root.glob('*/x64/signtool.exe')
                  if re.fullmatch(r'\d+(?:\.\d+){3}', p.parents[1].name)]
    if not candidates:
        raise SystemExit('Install Windows SDK signing tools first.')
    return max(candidates, key=lambda p: tuple(map(int, p.parents[1].name.split('.'))))


def sign_and_check(path, thumbprint, timestamp):
    tool = sdk_tool()
    # /sha1 selects an existing certificate by its public identifier.
    # SHA-256 is used for both the file and the RFC 3161 timestamp.
    if timestamp:
        subprocess.run([tool, 'sign', '/sha1', thumbprint, '/fd', 'SHA256',
                        '/tr', timestamp, '/td', 'SHA256', path], check=True)
    # A missing timestamp returns a warning (exit 2), which also stops packaging.
    subprocess.run([tool, 'verify', '/pa', '/all', '/tw', '/sha1', thumbprint, path],
                   check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--sign', metavar='THUMBPRINT', help='Sign using CurrentUser/My')
    mode.add_argument('--verify', metavar='THUMBPRINT', help='Check an already-signed EXE')
    mode.add_argument('--dev', action='store_true', help='Local unsigned development build only')
    parser.add_argument('--timestamp', help='HTTPS RFC 3161 service supplied by the issuer')
    args = parser.parse_args()
    thumb = args.sign or args.verify
    if not args.dev and not re.fullmatch('[0-9a-fA-F]{40}', thumb or ''):
        parser.error('Expected the 40 hex digits of the signing certificate thumbprint.')
    if bool(args.sign) != bool(args.timestamp):
        parser.error('--timestamp is required with --sign and only valid with --sign.')
    if args.timestamp:
        url = urlsplit(args.timestamp)
        if url.scheme != 'https' or not url.hostname or url.username is not None:
            parser.error('Use an HTTPS timestamp URL without credentials.')

    binary = (base / exe).read_bytes()
    offset = int.from_bytes(binary[60:64], 'little')
    if not binary.startswith(b'MZ') or binary[offset:offset+6] != b'PE\0\0\x64\x86':
        raise SystemExit('Expected a Windows x64 executable.')
    with TemporaryDirectory(dir=base) as stage:
        path = Path(stage) / exe
        path.write_bytes(binary)
        if not args.dev:
            sign_and_check(path, thumb, args.timestamp)
        payload = path.read_bytes()
        label = 'dev-unsigned' if args.dev else 'signed'
        archive = path.with_name(f'MadMovieRecorder-0_1_0-x64-{label}.zip')
        with ZipFile(archive, 'w', ZIP_DEFLATED, compresslevel=9) as z:
            z.writestr(exe, payload)
            z.writestr('README.txt', (base / 'README.md').read_text(encoding='utf8').encode('utf-8-sig'))
        with ZipFile(archive) as z:
            if z.testzip() or z.read(exe) != payload:
                raise SystemExit('ZIP integrity check failed.')
        digest = hashlib.sha256(archive.read_bytes()).hexdigest()
        destination = base / archive.name
        archive.replace(destination)
        print(destination.name, destination.stat().st_size, digest)


if __name__ == '__main__':
    try:
        main()
    except subprocess.CalledProcessError as error:
        raise SystemExit(f'SignTool failed or issued a warning ({error.returncode}). No ZIP produced.')
