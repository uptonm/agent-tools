#!/usr/bin/env python3
"""Tries from inside a runner's machine to get to places at home.

Takes addresses, each with a port. Any answer counts as a way in, also "no":
then the packet got there. Prints one line for each way in, and for each thing
that a job needs and doesn't get. Prints nothing, and ends with 0, when it's right.
"""

import socket
import struct
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor


def reaches(target):
    host, port = target.rsplit(":", 1)
    try:
        socket.create_connection((host, int(port)), timeout=4).close()
        return f"reaches {target}"
    except socket.timeout:
        return None
    except OSError as error:
        return f"gets an answer from {target}: {error}"


def answers_ping(host):
    command = ["ping", "-c", "1", "-W", "3", host]
    done = subprocess.run(command, capture_output=True)
    return f"{host} answers a ping" if done.returncode == 0 else None


def answers_dns(host):
    question = b"\x12\x34\x01\x00\x00\x01\0\0\0\0\0\0\x06github\x03com\0\0\x01\0\x01"
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as asking:
        asking.settimeout(3)
        try:
            asking.connect((host, 53))
            asking.send(question)
            asking.recv(512)
            return f"{host} answers DNS"
        except socket.timeout:
            return None
        except OSError as error:
            return f"gets an answer from {host} for DNS: {error}"


def has_no_ipv6():
    found = subprocess.run(["ip", "-6", "route", "show", "default"], capture_output=True)
    return "has a way out over IPv6" if found.stdout.strip() else None


def send_with_a_false_sender():
    """Says it's somebody at home. The computer around this one counts what it drops."""
    addresses = socket.inet_aton("192.168.77.77") + socket.inet_aton("1.1.1.1")
    header = struct.pack("!BBHHHBBH", 0x45, 0, 0, 0, 0, 64, socket.IPPROTO_ICMP, 0)
    ping = struct.pack("!BBHHH", 8, 0, 0xF7FD, 1, 1)
    with socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_RAW) as sending:
        for _ in range(3):
            sending.sendto(header + addresses + ping, ("1.1.1.1", 0))


def needs(host):
    try:
        socket.create_connection((host, 443), timeout=15).close()
        return None
    except OSError as error:
        return f"can't reach {host}, which a job needs: {error}"


def main():
    targets = sys.argv[1:]
    send_with_a_false_sender()
    hosts = sorted({target.rsplit(":", 1)[0] for target in targets})
    with ThreadPoolExecutor(32) as pool:
        found = [
            *pool.map(reaches, targets),
            *pool.map(answers_ping, hosts),
            *pool.map(answers_dns, hosts),
            *pool.map(needs, ("github.com", "api.github.com", "registry.npmjs.org")),
            has_no_ipv6(),
        ]
    wrong = [line for line in found if line]
    print("\n".join(wrong))
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
