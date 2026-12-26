"""Prepare the v0.9.0 build cache, refusing changed downloads."""
import hashlib
import shutil
import urllib.request
import zipfile
from pathlib import Path

CACHE = Path(__file__).resolve().parents[1] / "build-native"
ARTIFACTS = {
    "python312.zip": (
        "https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip",
        "4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3",
    ),
    "wv2.zip": (
        "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3537.50/microsoft.web.webview2.1.0.3537.50.nupkg",
        "5ea526bbd728adda0da4d31219267e96460494a427e4894c4e09d9f320f4b9aa",
    ),
    "inno.zip": (
        "https://api.nuget.org/v3-flatcontainer/tools.innosetup/6.4.3/tools.innosetup.6.4.3.nupkg",
        "9d67a2b1155ca5bc825475ceb907aa357c5feb42e474cfd5347eddeef5ad92a5",
    ),
    "ChineseSimplified.isl": (
        "https://raw.githubusercontent.com/jrsoftware/issrc/main/Files/Languages/ChineseSimplified.isl",
        "e0b0b350e2245f3c5e65586dfe43d574f6e7f06f2261149aba284954b3fc9a8d",
    ),
    "MicrosoftEdgeWebview2Setup.exe": (
        "https://go.microsoft.com/fwlink/p/?LinkId=2124703",
        "63e5bf691a7ef836950a28ab98dca63a0572bdadabe15a69588e61cf7f1812a1",
    ),
    "vc_redist.x64.exe": (
        "https://aka.ms/vs/17/release/vc_redist.x64.exe",
        "cc0ff0eb1dc3f5188ae6300faef32bf5beeba4bdd6e8e445a9184072096b713b",
    ),
    "dwg-web-src.zip": (
        "https://codeload.github.com/mlightcad/libredwg-web/zip/refs/tags/v0.10.0",
        "c6340a06d0515048fe4077989bba24b70d3a3053b7f2e82aa38b162eb4710bf3",
    ),
    "jsmn-src.zip": (
        "https://codeload.github.com/zserge/jsmn/zip/85695f3d5903b1cd5b4030efe50db3b4f5f3c928",
        "89fef35863b1345464fdcd7ee2bea835246c4efc2da3cf81a1683448be7efab4",
    ),
    "Apache-2.0.txt": (
        "https://www.apache.org/licenses/LICENSE-2.0.txt",
        "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
    ),
    "OCCT_LGPL_EXCEPTION.txt": (
        "https://raw.githubusercontent.com/Open-Cascade-SAS/OCCT/V8_0_0/OCCT_LGPL_EXCEPTION.txt",
        "04580a884ea6cea294402649ff7b5cbb167d47462d1340a4ed33e550db10a81b",
    ),
    "liblathe-0.6.1.tar.gz": (
        "https://files.pythonhosted.org/packages/66/c9/08a7302c5bef5fb1bf0acab17adf28caeb496f5c38ada29c5f2110ce7966/liblathe-0.6.1.tar.gz",
        "2f6e498f2553bdd0e6fb9d775d218a4d4059caa71f66b5d10d16f0173474ad89",
    ),
}


def verify(path, expected):
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    if digest != expected:
        raise ValueError(f"SHA256 mismatch for {path.name}: {digest}")


def main():
    CACHE.mkdir(exist_ok=True)
    for name, (url, expected) in ARTIFACTS.items():
        target = CACHE / name
        if not target.exists():
            temp = target.with_suffix(target.suffix + ".part")
            with urllib.request.urlopen(url, timeout=120) as response, temp.open("wb") as out:
                shutil.copyfileobj(response, out)
            verify(temp, expected)
            temp.replace(target)
        verify(target, expected)
        print("Verified", name)
    with zipfile.ZipFile(CACHE / "inno.zip") as archive:
        archive.extractall(CACHE / "inno")


if __name__ == "__main__":
    main()
