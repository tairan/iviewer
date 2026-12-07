#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -n ${DEVELOPMENT_TEAM:-} ]]; then
    echo "$DEVELOPMENT_TEAM"
    exit 0
fi
if [[ -f macOS/Config/Local.xcconfig ]]; then
    team=$(xcodebuild -project macOS/iViewer.xcodeproj -target iViewer -configuration Debug -showBuildSettings -json |
        python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["buildSettings"].get("DEVELOPMENT_TEAM", ""))')
    if [[ -n $team ]]; then echo "$team"; exit 0; fi
fi
# Match certificates to valid identities, so an expired certificate or one
# without a private key cannot select the wrong team.
python3 - <<'PY'
import hashlib, re, ssl, subprocess, sys

def security(*args):
    return subprocess.check_output(['security', *args], text=True)

identities = set(re.findall(r'\b([0-9A-F]{40}) "Apple Development:', security('find-identity', '-v', '-p', 'codesigning')))
teams = set()
if identities:
    certificates = security('find-certificate', '-a', '-c', 'Apple Development:', '-p')
    for pem in re.findall(r'-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----', certificates, re.S):
        if hashlib.sha1(ssl.PEM_cert_to_DER_cert(pem)).hexdigest().upper() in identities:
            subject = subprocess.check_output(['openssl', 'x509', '-noout', '-subject', '-nameopt', 'RFC2253'], input=pem, text=True)
            team = re.search(r'\bOU=([A-Z0-9]{10})\b', subject)
            if team:
                teams.add(team[1])
if len(teams) != 1:
    sys.exit('Set DEVELOPMENT_TEAM in the environment or macOS/Config/Local.xcconfig and install an Apple Development identity.')
print(teams.pop())
PY
