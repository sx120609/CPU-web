#!/usr/bin/env python3
"""Update only the existing miniapp.cputime.cn include. Defaults to a read-only check."""
from hashlib import sha256
from pathlib import Path
import fcntl
import os
import shutil
import subprocess
import sys
import tempfile

SITE = Path('/www/server/panel/vhost/nginx/extension/miniapp.cputime.cn/cputime-wechat.conf')
NGINX = '/www/server/nginx/sbin/nginx'
PREVIOUS = '6a57d0977415aa2d558425ae2a3d601fba6421fbca3c96f1f994469323e987e9'
UPDATED = '929a74483818d118ca8bc3ff88ff76b899b1318cf9897baa2cd60ae16be035a7'
CONFIG = Path(__file__).resolve().with_name('miniapp.locations.conf')
BACKUP = SITE.with_name('.cputime-wechat.' + PREVIOUS[:16] + '.bak')


def digest(file):
    if file.is_symlink() or not file.is_file():
        raise SystemExit('Missing file or unexpected symlink: ' + str(file))
    return sha256(file.read_bytes()).hexdigest()


def nginx(*args):
    subprocess.run([NGINX, *args], check=True)


def switch(current, source, wanted):
    if digest(source) != wanted:
        raise SystemExit('Invalid candidate checksum')
    fd, name = tempfile.mkstemp(dir=str(SITE.parent), prefix='.mp-sso-', suffix='.tmp')
    os.close(fd)
    temp = Path(name)
    try:
        meta = SITE.stat()
        shutil.copyfile(str(source), name)
        os.chown(name, meta.st_uid, meta.st_gid)
        shutil.copystat(str(SITE), name)
        if digest(temp) != wanted or digest(SITE) != current:
            raise SystemExit('Configuration changed while preparing the update')
        os.replace(name, str(SITE))
    finally:
        if temp.exists():
            temp.unlink()


def update(mode):
    if mode not in ('check', 'apply', 'rollback'):
        raise SystemExit('Use check, apply or rollback')
    if SITE.resolve() != SITE:
        raise SystemExit('Unexpected include path')
    initial = digest(SITE)
    print('miniapp.cputime.cn include', initial)
    if initial not in (PREVIOUS, UPDATED):
        raise SystemExit('Unexpected live config. Review changes before proceeding.')
    nginx('-t', '-q')
    if mode == 'check':
        return
    target = UPDATED if mode == 'apply' else PREVIOUS
    if initial == target:
        print('Already at requested revision')
        return
    if digest(CONFIG) != UPDATED:
        raise SystemExit('Check the local config file')
    if initial == PREVIOUS and not BACKUP.exists():
        os.link(str(SITE), str(BACKUP))
    if digest(BACKUP) != PREVIOUS:
        raise SystemExit('Backup missing or does not match')
    switch(initial, CONFIG if mode == 'apply' else BACKUP, target)
    reloading = False
    try:
        nginx('-t', '-q')
        reloading = True
        nginx('-s', 'reload')
    except BaseException:
        switch(target, BACKUP if initial == PREVIOUS else CONFIG, initial)
        nginx('-t', '-q')
        if reloading:
            nginx('-s', 'reload')
        print('Restored previous configuration')
        raise
    print('Reload requested', digest(SITE))


if __name__ == '__main__':
    if len(sys.argv) > 2:
        raise SystemExit('Provide one action')
    fd = os.open(str(SITE.parent), os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        update(sys.argv[1] if len(sys.argv) == 2 else 'check')
    finally:
        os.close(fd)
