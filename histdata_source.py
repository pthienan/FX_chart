"""Longer M15 and M30 history.

Yahoo only returns about 60 days of bars shorter than one hour. HistData publishes
free one-minute ASCII (US Eastern time, no daylight saving). Those minutes are
folded into M15 and M30 and stored in the same cache the hourly Yahoo update merges,
so the recent bars stay Yahoo and the older ones remain.
"""
import io
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

import pandas as pd

AGG = {"open": "first", "high": "max", "low": "min", "close": "last"}
PAIRS = {"EURUSD": "EURUSD", "GBPUSD": "GBPUSD", "AUDUSD": "AUDUSD", "USDJPY": "USDJPY", "XAUUSD": "XAUUSD"}
# Same depth Yahoo already gives on H1, so M15 can scroll about two years.
LOOKBACK_DAYS = 730
FRAMES = {"M15": "15min", "M30": "30min"}
PAGE = "https://www.histdata.com/download-free-forex-historical-data/?/ascii/1-minute-bar-quotes/"
UA = "Mozilla/5.0"


def _read(url, data=None, referer=None):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, "Referer": referer or url})
    with urllib.request.urlopen(req, timeout=90) as res:
        return res.read()


def _token(html):
    match = re.search(rb'id="tk"[^>]*value="([0-9a-f]{32})"', html)
    if not match:
        match = re.search(rb'value="([0-9a-f]{32})"', html)
    if not match:
        raise RuntimeError("HistData không có token tải")
    return match.group(1).decode()


def _page(pair, year, month):
    if month:
        return f"{PAGE}{pair.lower()}/{year}/{month}"
    return f"{PAGE}{pair.lower()}/{year}"


def download_m1(pair, year, month=None):
    page = _page(pair, year, month)
    token = _token(_read(page))
    body = urllib.parse.urlencode({
        "tk": token,
        "date": str(year),
        "datemonth": f"{year}{month:02d}" if month else str(year),
        "platform": "ASCII",
        "timeframe": "M1",
        "fxpair": pair.upper(),
    }).encode()
    blob = _read("https://www.histdata.com/get.php", data=body, referer=page)
    with zipfile.ZipFile(io.BytesIO(blob)) as archive:
        name = next(n for n in archive.namelist() if n.lower().endswith(".csv"))
        text = archive.read(name).decode("utf-8", "replace")
    df = pd.read_csv(io.StringIO(text), sep=";", header=None,
                     names=["time", "open", "high", "low", "close", "vol"])
    df["time"] = pd.to_datetime(df["time"], format="%Y%m%d %H%M%S", errors="coerce")
    df = df.dropna(subset=["time"])
    df.index = (df["time"] + pd.Timedelta(hours=5)).dt.tz_localize("UTC")
    df = df[["open", "high", "low", "close"]].astype(float)
    df["high"] = df[["open", "high", "close"]].max(axis=1)
    df["low"] = df[["open", "low", "close"]].min(axis=1)
    return df.sort_index()


def _slots(now, target):
    """Past years are one file each. HistData only splits the current year into months."""
    slots = [(year, None) for year in range(target.year, now.year)]
    slots.extend((now.year, month) for month in range(1, now.month + 1))
    return slots


def _fold(m1, target):
    m1 = m1[m1.index >= target]
    if m1.empty:
        return {}
    return {tf: m1.resample(rule, label="left", closed="left").agg(AGG).dropna() for tf, rule in FRAMES.items()}


def backfill(sym, load_cache, merge_save, data_dir):
    """Fill M15 and M30 older than Yahoo's window. Returns bar counts, or None when already done."""
    pair = PAIRS.get(sym)
    if not pair:
        return None
    stamp = data_dir / f".histdata_{sym}"
    if stamp.exists():
        return None
    now = pd.Timestamp.now(tz="UTC")
    target = (now - pd.Timedelta(days=LOOKBACK_DAYS)).floor("D")
    old = load_cache(sym, "M15")
    if old is not None and not old.empty and old.index.min() <= target + pd.Timedelta(days=14):
        stamp.write_text(target.date().isoformat(), encoding="utf-8")
        return None
    counts = {}
    for year, month in _slots(now, target):
        optional = year == now.year and month == now.month
        print(f"[histdata] {sym} {year}-{month or 'year'}", flush=True)
        try:
            folded = _fold(download_m1(pair, year, month), target)
        except (urllib.error.URLError, urllib.error.HTTPError, RuntimeError, zipfile.BadZipFile, StopIteration) as exc:
            if optional:
                print(f"[histdata] {sym} {year}-{month or 'year'}: bỏ qua ({exc})")
                continue
            raise
        for tf, df in folded.items():
            counts[tf] = len(merge_save(sym, tf, df, prefer_existing=True))
        time.sleep(0.4)
    if counts:
        stamp.write_text(target.date().isoformat(), encoding="utf-8")
    return counts or None
