"""Validate release inputs before using them in paths, tags or Xcode settings."""
import re
import sys

number = r'(?:0|[1-9][0-9]*)'
prerelease = rf'(?:{number}|[0-9]*[A-Za-z-][0-9A-Za-z-]*)'
semver = rf'{number}\.{number}\.{number}(?:-{prerelease}(?:\.{prerelease})*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?'
if not re.fullmatch(semver, sys.argv[1]):
    sys.exit('Expected a SemVer version such as 0.1.0')
if len(sys.argv) > 2 and not re.fullmatch(r'[1-9][0-9]*', sys.argv[2]):
    sys.exit('Expected a positive integer build number')
