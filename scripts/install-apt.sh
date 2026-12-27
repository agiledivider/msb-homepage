#!/bin/sh
# install-apt.sh — install Debian packages into an image at a fixed state (S2.17).
#
#   sh install-apt.sh <package>...      (in a Dockerfile, FROM a Debian-based image)
#
# Debian's normal servers only offer today's version, so the same Dockerfile
# would give another image next week. Debian also keeps every past day at
# snapshot.debian.org, and Debian base images name the day they were built from
# in their source list. Packages come from that day: the pinned base image
# decides their versions, and a new base image (proposed by Renovate) brings
# newer ones along.
set -eu
sources=/etc/apt/sources.list.d/debian.sources

# "# http://snapshot.debian.org/archive/…/<day>" becomes the address in use.
# An old day's index has expired by design; its signature is still checked.
sed -i -e '/^URIs:/d' \
  -e 's|^# \(http://snapshot\.debian\.org/archive/[a-z-]*/[0-9TZ]*\)$|URIs: \1\nCheck-Valid-Until: no|' "$sources"
[ "$(grep -c '^URIs: http://snapshot' "$sources")" -eq "$(grep -c '^Types:' "$sources")" ] || {
  echo "install-apt.sh: $sources names no snapshot day for every entry (base image changed?)" >&2
  exit 1
}

apt-get -o Acquire::Retries=5 update
DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=5 install -y --no-install-recommends "$@"
rm -rf /var/lib/apt/lists/*

# The same packages should be the same layer in every build (S6.13): drop the
# logs and the linker's cache of file times, and date what was just written with
# that day. Keep this script the last thing in its RUN, or later files get a new time.
rm -rf /var/log/apt /var/log/dpkg.log /var/log/alternatives.log /var/cache/ldconfig/aux-cache
day="$(sed -n 's|^URIs: .*/\([0-9]\{8\}\)T.*|\1|p' "$sources" | head -1)"
find /etc /run /usr /var -xdev -newermt "$day" ! -path /etc/hosts ! -path /etc/resolv.conf -exec touch -h -d "$day" {} +
