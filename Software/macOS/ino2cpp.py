#!/usr/bin/env python3
"""Turn the firmware's .ino sketch into a .cpp: add Arduino.h and the function prototypes, as the Arduino build does.

usage: ino2cpp.py sketch.ino output.cpp
"""
import re
import sys

FUNCTION = re.compile(
    r"^(?!static|inline|else|if|for|while|switch|return)"
    r"([A-Za-z_][\w:<>]*[\s*&]+(?:[A-Za-z_]\w*[\s*&]+)*[A-Za-z_]\w*\s*\([^;{}=]*\))\s*(?:\{|(?://.*)?$)"
)

source, target = sys.argv[1:]
with open(source, encoding="utf8") as f:
    lines = f.read().split("\n")

prototypes, first = [], None
for number, line in enumerate(lines):
    match = FUNCTION.match(line)
    if match and "::" not in match.group(1):
        first = number if first is None else first
        if "IRAM_ATTR" not in line:
            prototypes.append(match.group(1) + ";")
if first is None:
    sys.exit(f"{source}: no functions found")

name = source.replace("\\", "/")
output = ["#include <Arduino.h>", f'#line 1 "{name}"', *lines[:first], *prototypes, f'#line {first + 1} "{name}"', *lines[first:]]
with open(target, "w", encoding="utf8") as f:
    f.write("\n".join(output))
