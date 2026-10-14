"""Offline proof-tool gate. Live staging commands are separate entrypoints."""
import argparse
import ipaddress
import os
import socket
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from proof_common import ProofError, atomic_json, cli_entry, local_path, redact

TOOLS = Path(__file__).resolve().parent


def print_output(line):
    # PowerShell can give Python a cp1252 pipe even when Node emits UTF-8.
    value = redact(line.decode('utf-8', errors='replace'))
    encoding = sys.stdout.encoding or 'utf-8'
    print(value.encode(encoding, errors='backslashreplace').decode(encoding), end='')


def run_offline_tests():
    """Block external sockets even if a regression removes a host guard."""
    connect = socket.socket.connect
    connect_ex = socket.socket.connect_ex
    resolve = socket.getaddrinfo

    def local(address):
        try:
            if address[0] == 'localhost' or ipaddress.ip_address(address[0]).is_loopback:
                return
        except (ValueError, TypeError, IndexError):
            pass
        raise ProofError('Offline gate forbids external network access')

    def guarded_connect(sock, address):
        local(address)
        return connect(sock, address)

    def guarded_connect_ex(sock, address):
        local(address)
        return connect_ex(sock, address)

    def guarded_resolve(host, *args, **kwargs):
        if host is not None:
            local((host,))
        return resolve(host, *args, **kwargs)

    sys.dont_write_bytecode = True
    with patch.object(socket.socket, 'connect', guarded_connect), patch.object(socket.socket, 'connect_ex', guarded_connect_ex), patch.object(socket, 'getaddrinfo', guarded_resolve):
        suite = unittest.defaultTestLoader.discover(str(TOOLS / 'tests'), pattern='test_*.py')
        result = unittest.TextTestRunner(verbosity=2).run(suite)
    if not result.wasSuccessful():
        return 1
    env = os.environ.copy()
    for key in ('STAGING_CA_EMAIL', 'STAGING_CA_PASSWORD', 'NODE_OPTIONS'):
        env.pop(key, None)
    command = ['node', '--require', str(TOOLS / 'tests' / 'network_offline.cjs'), '--test', str(TOOLS / 'tests' / 'staging_login.test.cjs')]
    child = subprocess.Popen(command, cwd=TOOLS.parents[1], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    for line in iter(child.stdout.readline, b''):
        print_output(line)
    return child.wait()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--evidence', type=Path, help='Optional fresh offline receipt directory')
    args = parser.parse_args()
    if args.evidence:
        args.evidence = local_path(args.evidence)
    if not sys.flags.isolated:
        raise ProofError('Run this tool with python -I')
    if args.evidence and args.evidence.exists():
        raise ProofError('Choose a fresh evidence directory')
    code = run_offline_tests()
    if args.evidence:
        atomic_json(args.evidence / 'offline-gate.json', {'exit_code': code, 'offline': True, 'live_proof': 'NOT RUN'})
    print(f'Offline acceptance gate: exit {code}; staging/manual proof NOT RUN')
    return code


if __name__ == '__main__':
    sys.exit(cli_entry(main))
