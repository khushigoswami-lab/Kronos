"""Offline proof-tool gate. Live staging commands are separate entrypoints."""
import argparse
import os
import socket
import subprocess
import sys
import unittest
from types import ModuleType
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
    """Use doubles only; prevent every real socket/DNS and PowerPoint COM boundary."""
    attempts = {'network': 0, 'real_com': 0}

    def no_network(*args, **kwargs):
        attempts['network'] += 1
        raise ProofError('Offline gate forbids all network access, including loopback')

    def no_bind(*args, **kwargs):
        # urllib3 probes IPv6 support at import by binding ::1. Double that
        # capability probe too; no real bind or listening service is permitted.
        raise OSError('Offline gate disables socket binding')

    def no_com(*args, **kwargs):
        attempts['real_com'] += 1
        raise ProofError('Offline gate forbids real PowerPoint COM access')

    com = ModuleType('win32com')
    client = ModuleType('win32com.client')
    client.DispatchEx = client.Dispatch = client.GetActiveObject = no_com
    com.client = client
    pythoncom = ModuleType('pythoncom')
    pythoncom.CoCreateInstance = pythoncom.GetActiveObject = no_com
    sys.dont_write_bytecode = True
    with patch.object(socket.socket, 'connect', no_network), patch.object(socket.socket, 'connect_ex', no_network), patch.object(socket.socket, 'bind', no_bind), patch.object(socket, 'getaddrinfo', no_network), patch.dict(sys.modules, {'win32com': com, 'win32com.client': client, 'pythoncom': pythoncom}):
        suite = unittest.defaultTestLoader.discover(str(TOOLS / 'tests'), pattern='test_*.py')
        result = unittest.TextTestRunner(verbosity=2).run(suite)
    print('Offline Python boundaries: ' + str(attempts))
    if any(attempts.values()):
        return 1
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
