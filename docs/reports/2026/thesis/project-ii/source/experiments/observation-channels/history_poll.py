# Tham do tep History cua Chromium (chi doc) bang ba cach: sao chep tep, mode=ro, immutable=1.
import sys, os, time, json, shutil, sqlite3
from pathlib import Path
hist, out, stop = sys.argv[1], sys.argv[2], sys.argv[3]
interval = float(sys.argv[4]) if len(sys.argv) > 4 else 0.2
maxsec = float(sys.argv[5]) if len(sys.argv) > 5 else 300
Q = ("select v.id,u.url,v.visit_time,v.visit_duration from visits v join urls u on u.id=v.url "
     "where u.url like 'http://127.0.0.1%' order by v.id")
tmp = str(Path(out).with_name('hist-copy.db'))
def via_copy():
    shutil.copyfile(hist, tmp)
    for s in ('-wal', '-journal', '-shm'):
        if os.path.exists(hist + s): shutil.copyfile(hist + s, tmp + s)
        elif os.path.exists(tmp + s): os.remove(tmp + s)
    con = sqlite3.connect(tmp); r = con.execute(Q).fetchall(); con.close(); return r
def via_uri(mode):
    def f():
        con = sqlite3.connect(Path(hist).as_uri() + '?' + mode, uri=True, timeout=0)
        try: return con.execute(Q).fetchall()
        finally: con.close()
    return f
methods = {'copy': via_copy, 'mode_ro': via_uri('mode=ro'), 'immutable': via_uri('immutable=1')}
last = {m: None for m in methods}
stats = {m: {'ok': 0, 'err': 0, 'errmsgs': {}} for m in methods}
def conv(rows):
    return [[r[0], r[1], r[2] / 1000 - 11644473600000, r[3] / 1e6] for r in rows]  # visit_time -> ms unix, duration -> s
f = open(out, 'a', encoding='utf-8')
t_end = time.time() + maxsec
while not os.path.exists(stop) and time.time() < t_end:
    for m, fn in methods.items():
        t = time.time() * 1000
        try:
            rows = conv(fn()); stats[m]['ok'] += 1; key = json.dumps(rows)
            if key != last[m]:
                last[m] = key; f.write(json.dumps({'t': t, 'method': m, 'rows': rows}) + '\n'); f.flush()
        except Exception as e:
            stats[m]['err'] += 1; msg = type(e).__name__ + ': ' + str(e)[:100]
            stats[m]['errmsgs'][msg] = stats[m]['errmsgs'].get(msg, 0) + 1
    time.sleep(interval)
f.write(json.dumps({'summary': stats}) + '\n'); f.close()
